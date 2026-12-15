from datetime import datetime, timezone
import json
import os
from pathlib import Path
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from sync_to_supabase import COLUMNS, KEYS, SupabaseRest


ROOT = Path(__file__).resolve().parents[1]
VERSION = 1
CONTENT_TABLES = tuple(COLUMNS)
PERSONAL_COLUMNS = {
    "profiles": "id display_name role created_at",
    "learning_progress": "user_id lesson_id status last_video_seconds updated_at",
    "notes": "id user_id lesson_id video_seconds body_md created_at updated_at",
    "quiz_attempts": "id user_id quiz_id correct total score submitted_at",
    "quiz_answers": "attempt_id question_id selected_option_ids is_correct",
    "flashcard_reviews": "user_id flashcard_id ease interval_days repetitions due_at last_rating reviewed_at",
}
ALL_COLUMNS = {**COLUMNS, **PERSONAL_COLUMNS}
ALL_COLUMNS["courses"] += " created_at updated_at"
ALL_COLUMNS["flashcards"] += " created_at"
ALL_KEYS = {**KEYS, **{table: ("id",) for table in PERSONAL_COLUMNS}}
ALL_KEYS.update(learning_progress=("user_id", "lesson_id"), quiz_answers=("attempt_id", "question_id"),
                flashcard_reviews=("user_id", "flashcard_id"))
RESTORE_ORDER = ("courses", "modules", "documents", "lessons", "lesson_sources", "videos", "lesson_videos",
                 "quizzes", "questions", "question_options", "profiles", "flashcards", "learning_progress",
                 "notes", "quiz_attempts", "quiz_answers", "flashcard_reviews")
READ_ONLY_HISTORY = {"quiz_attempts", "quiz_answers", "flashcard_reviews"}


def data_path(root, path):
    root = Path(root).resolve()
    allowed = (ROOT / "data").resolve()
    target = Path(path).resolve()
    if (root != ROOT and not root.is_relative_to(allowed)) or not target.is_relative_to((root / "data").resolve()):
        raise ValueError("Đường dẫn phải nằm trong data/ của dự án")
    if not allowed.is_relative_to(ROOT) or not target.is_relative_to(allowed) or target == (root / "data").resolve():
        raise ValueError("Đường dẫn phải nằm bên dưới data/")
    return target


def local_environment(root):
    values = {}
    path = Path(root) / ".env"
    if path.is_file():
        for line in path.read_text(encoding="utf-8-sig").splitlines():
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            name, sep, value = line.removeprefix("export ").partition("=")
            if sep:
                values[name.strip()] = value.strip().strip("\"'")
    values.update(os.environ)
    return values


def credentials(root):
    env = local_environment(root)
    url, key = env.get("SUPABASE_URL"), env.get("SUPABASE_SERVICE_ROLE_KEY")
    if not url or not key:
        raise ValueError("Cần SUPABASE_URL và SUPABASE_SERVICE_ROLE_KEY trong môi trường hoặc .env cục bộ")
    return url, key


def secret_values(root):
    return [value for name, value in local_environment(root).items()
            if value and any(word in name.upper() for word in ("KEY", "SECRET", "TOKEN", "PASSWORD"))]


def json_bytes(value):
    return (json.dumps(value, ensure_ascii=False, indent=2, sort_keys=True) + "\n").encode("utf-8")


def table_rows(table, rows):
    if table not in ALL_COLUMNS or not isinstance(rows, list):
        raise ValueError("Bảng hoặc dữ liệu không hợp lệ")
    result, seen = [], set()
    for row in rows:
        if not isinstance(row, dict):
            raise ValueError("Hàng dữ liệu không hợp lệ")
        value = {key: row[key] for key in ALL_COLUMNS[table].split() if key in row}
        key = row_key(table, value)
        if key in seen:
            raise ValueError("Khóa trùng trong " + table)
        seen.add(key)
        result.append(value)
    return result


def row_key(table, row):
    try:
        key = tuple(row[column] for column in ALL_KEYS[table])
        if not all(isinstance(value, str) and value for value in key if not isinstance(value, int)) or any(value is None for value in key):
            raise ValueError("Khóa không hợp lệ")
        hash(key)
        return key
    except (KeyError, TypeError):
        raise ValueError("Thiếu khóa hợp lệ trong " + table) from None


def timestamp(value):
    try:
        result = datetime.fromisoformat(value.replace("Z", "+00:00"))
        if result.tzinfo is None:
            raise ValueError()
        return result.astimezone(timezone.utc)
    except (ValueError, TypeError, AttributeError):
        raise ValueError("updated_at phải có múi giờ hợp lệ") from None


class BackupRest(SupabaseRest):
    def request(self, table, query, method="GET", rows=None, extra_headers=None):
        if table not in ALL_COLUMNS or method not in ("GET", "POST", "PATCH"):
            raise ValueError("Bảng hoặc thao tác không được phép")
        headers = {"apikey": self.key, "Authorization": "Bearer " + self.key, "Content-Type": "application/json"}
        headers.update(extra_headers or {})
        body = json_bytes(rows) if rows is not None else None
        request = Request(self.base + table + "?" + urlencode(query), data=body, headers=headers, method=method)
        for attempt in range(3):
            try:
                with urlopen(request, timeout=30) as response:
                    raw = response.read()
                    return json.loads(raw) if raw else None
            except HTTPError as exc:
                if method == "GET" and exc.code in (429, 500, 502, 503, 504) and attempt < 2:
                    time.sleep(0.25 * (2 ** attempt))
                    continue
                raise RuntimeError(f"Supabase {table}: HTTP {exc.code}") from None
            except (URLError, TimeoutError, OSError):
                if method == "GET" and attempt < 2:
                    time.sleep(0.25 * (2 ** attempt))
                    continue
                raise RuntimeError("Không kết nối được Supabase: " + table) from None


def snapshot(client, tables, include_personal=False, page_size=500):
    result = {}
    for table in tables:
        rows, offset = [], 0
        while True:
            query = {"select": ALL_COLUMNS[table].replace(" ", ","), "order": ",".join(ALL_KEYS[table]),
                     "offset": offset, "limit": page_size}
            if table == "flashcards" and not include_personal:
                query["owner_id"] = "is.null"
            batch = client.request(table, query)
            if not isinstance(batch, list):
                raise ValueError("REST không trả về danh sách: " + table)
            rows.extend(batch)
            if not batch:
                break
            offset += len(batch)
        result[table] = table_rows(table, rows)
        if table == "flashcards" and not include_personal:
            result[table] = [row for row in result[table] if row.get("owner_id") is None]
    return result
