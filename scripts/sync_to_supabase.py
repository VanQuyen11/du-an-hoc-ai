import argparse
import json
import os
from pathlib import Path
import re
import sys
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlparse
from urllib.request import Request, urlopen
import uuid

from validate_content import ROOT, read_json, validate_module


NAMESPACE = uuid.UUID("ff37a493-6531-4885-8396-122e1b0ccca2")
YOUTUBE_ID_RE = re.compile(r"^[A-Za-z0-9_-]{11}$")
VIDEO_STATUSES = {"verified", "unverified", "unavailable"}
VIDEO_ROLES = {"primary", "supplementary"}


COLUMNS = {
    "courses": "id slug title description level estimated_minutes position",
    "modules": "id course_id slug title description position",
    "documents": "id title storage_path sha256 mime_type size_bytes page_count shareable",
    "lessons": "id module_id slug title summary objectives prerequisites content_md key_takeaways estimated_minutes difficulty position",
    "lesson_sources": "lesson_id document_id page_start page_end",
    "videos": "id youtube_id title channel duration_seconds language status verified_at",
    "lesson_videos": "lesson_id video_id role score reason",
    "quizzes": "id lesson_id title kind position",
    "questions": "id quiz_id type prompt explanation difficulty source_document_id page_start page_end position",
    "question_options": "id question_id label is_correct position",
    "flashcards": "id lesson_id owner_id front back source_document_id page_start page_end",
}
KEYS = {table: ("id",) for table in COLUMNS}
KEYS.update(lesson_sources=("lesson_id", "document_id", "page_start"), lesson_videos=("lesson_id", "video_id"))


def source_columns(source):
    return {"source_document_id": source["document_id"], "page_start": source["page_start"], "page_end": source["page_end"]}


def stable_video_id(youtube_id):
    return str(uuid.uuid5(NAMESPACE, "video:" + youtube_id))


def _merge_video_row(existing_row, incoming_row):
    if existing_row["status"] == "unavailable":
        return existing_row
    if incoming_row["status"] == "unavailable":
        existing_row.update(incoming_row)
        return existing_row
    if incoming_row["status"] == "verified":
        if existing_row["status"] != "verified" or (incoming_row.get("verified_at") or "") > (existing_row.get("verified_at") or ""):
            existing_row.update(incoming_row)
    return existing_row


def build_mapping(manifest, authored, video_catalog=None):
    mapping = {table: [] for table in COLUMNS}
    index = {lesson["id"]: lesson for lesson in authored}
    manifest_lesson_ids = {l["id"] for l in manifest["lessons"]}
    if len(index) != len(authored) or set(index) - manifest_lesson_ids:
        raise ValueError("Duplicate or unknown authored lessons")
    for table in ("courses", "modules", "documents", "lessons", "lesson_sources", "videos", "lesson_videos"):
        allowed = COLUMNS[table].split()
        for row in manifest.get(table, []):
            value = {k: v for k, v in row.items() if k in allowed}
            if table == "lessons":
                value = {k: row[k] for k in ("id", "module_id", "slug", "title", "position")}
                if row["id"] in index:
                    value.update({k: v for k, v in index[row["id"]].items() if k in allowed})
            if table == "documents":
                value["shareable"] = False
            mapping[table].append(value)
    if video_catalog is not None:
        if not isinstance(video_catalog, dict) or not isinstance(video_catalog.get("lessons", []), list):
            raise ValueError("Invalid videos catalog")
        videos_by_id = {row["id"]: row for row in mapping["videos"]}
        youtube_to_id = {row["youtube_id"]: row["id"] for row in mapping["videos"]}
        for entry in video_catalog.get("lessons", []):
            if not isinstance(entry, dict):
                raise ValueError("Invalid lesson entry in videos catalog")
            lesson_id = entry.get("lesson_id")
            if lesson_id not in manifest_lesson_ids:
                raise ValueError(f"Unknown lesson_id in videos catalog: {lesson_id}")
            for video in entry.get("videos", []):
                if not isinstance(video, dict):
                    raise ValueError("Invalid video entry in videos catalog")
                youtube_id = video.get("youtube_id")
                if not isinstance(youtube_id, str) or not YOUTUBE_ID_RE.match(youtube_id):
                    raise ValueError(f"Invalid youtube_id: {youtube_id}")
                title = video.get("title")
                if not isinstance(title, str) or not title.strip():
                    raise ValueError(f"Missing title for video: {youtube_id}")
                status = video.get("status", "unverified")
                if status not in VIDEO_STATUSES:
                    raise ValueError(f"Invalid video status for {youtube_id}: {status}")
                verified_at = video.get("verified_at")
                if status == "verified" and (not isinstance(verified_at, str) or not verified_at.strip()):
                    raise ValueError(f"Verified video requires verified_at: {youtube_id}")
                duration_seconds = video.get("duration_seconds")
                if duration_seconds is not None and (type(duration_seconds) is not int or duration_seconds < 0):
                    raise ValueError(f"Invalid duration_seconds for video: {youtube_id}")
                role = video.get("role")
                if role not in VIDEO_ROLES:
                    raise ValueError(f"Invalid video role for {youtube_id}: {role}")
                score = video.get("score")
                if score is not None and (isinstance(score, bool) or not isinstance(score, (int, float))):
                    raise ValueError(f"Invalid video score for {youtube_id}")
                video_id = youtube_to_id.get(youtube_id) or stable_video_id(youtube_id)
                video_row = {
                    "id": video_id,
                    "youtube_id": youtube_id,
                    "title": title,
                    "channel": video.get("channel"),
                    "duration_seconds": duration_seconds,
                    "language": video.get("language"),
                    "status": status,
                    "verified_at": verified_at,
                }
                if video_id in videos_by_id:
                    _merge_video_row(videos_by_id[video_id], video_row)
                else:
                    videos_by_id[video_id] = video_row
                    youtube_to_id[youtube_id] = video_id
                    mapping["videos"].append(video_row)
                mapping["lesson_videos"].append({
                    "lesson_id": lesson_id,
                    "video_id": video_id,
                    "role": role,
                    "score": score,
                    "reason": video.get("reason"),
                })
    for lesson in authored:
        quiz = lesson["quiz"]
        if quiz["questions"]:
            mapping["quizzes"].append({"id": quiz["id"], "lesson_id": lesson["id"], "title": quiz["title"], "kind": quiz["kind"], "position": 1})
        for position, question in enumerate(quiz["questions"], 1):
            row = {k: question[k] for k in ("id", "type", "prompt", "explanation", "difficulty")}
            row.update(quiz_id=quiz["id"], position=position, **source_columns(question["source"]))
            mapping["questions"].append(row)
            for option_position, option in enumerate(question["options"], 1):
                mapping["question_options"].append({**option, "question_id": question["id"], "position": option_position})
        for card in lesson["flashcards"]:
            mapping["flashcards"].append({k: card[k] for k in ("id", "front", "back")} | {
                "lesson_id": lesson["id"], "owner_id": None, **source_columns(card["source"])})
    seen_youtube_ids = set()
    for row in mapping["videos"]:
        youtube_id = row.get("youtube_id")
        if not isinstance(youtube_id, str) or not YOUTUBE_ID_RE.match(youtube_id):
            raise ValueError(f"Invalid youtube_id in videos: {youtube_id}")
        if youtube_id in seen_youtube_ids:
            raise ValueError(f"Duplicate youtube_id in videos: {youtube_id}")
        seen_youtube_ids.add(youtube_id)
        if row.get("status") not in VIDEO_STATUSES:
            raise ValueError(f"Invalid status in videos: {row.get('status')}")
        if row["status"] == "verified" and not row.get("verified_at"):
            raise ValueError(f"Verified video requires verified_at: {youtube_id}")
    primaries = set()
    for row in mapping["lesson_videos"]:
        if row.get("role") not in VIDEO_ROLES:
            raise ValueError(f"Invalid role in lesson_videos: {row.get('role')}")
        if row["role"] == "primary":
            if row["lesson_id"] in primaries:
                raise ValueError(f"Multiple primary videos for lesson {row['lesson_id']}")
            primaries.add(row["lesson_id"])
    for table, rows in mapping.items():
        if any(set(row) - set(COLUMNS[table].split()) for row in rows):
            raise ValueError(f"Unknown columns in {table}")
        keys = [tuple(row[k] for k in KEYS[table]) for row in rows]
        if len(keys) != len(set(keys)):
            raise ValueError(f"Duplicate keys in {table}")
    return mapping


def plan_sync(mapping, existing):
    plan = {}
    for table, rows in mapping.items():
        if table not in COLUMNS:
            raise ValueError(f"Forbidden table: {table}")
        old = {tuple(row[k] for k in KEYS[table]): row for row in existing.get(table, [])}
        counts = {"inserts": 0, "updates": 0, "unchanged": 0}
        changes = []
        for row in rows:
            key = tuple(row[k] for k in KEYS[table])
            before = old.get(key)
            if table == "flashcards" and (row.get("owner_id") is not None or (before and before.get("owner_id") is not None)):
                raise ValueError("Refusing to touch a personal flashcard")
            action = "inserts" if before is None else "unchanged" if all(before.get(k) == v for k, v in row.items()) else "updates"
            counts[action] += 1
            if action != "unchanged":
                changes.append(row)
        plan[table] = {**counts, "rows": changes}
    if "lesson_videos" in mapping:
        merged_links = {tuple(row[k] for k in KEYS["lesson_videos"]): row for row in existing.get("lesson_videos", [])}
        for row in mapping["lesson_videos"]:
            key = tuple(row[k] for k in KEYS["lesson_videos"])
            merged_links[key] = {**merged_links.get(key, {}), **row}
        primaries = set()
        for row in merged_links.values():
            if row.get("role") == "primary":
                if row["lesson_id"] in primaries:
                    raise ValueError(f"Multiple primary videos for lesson {row['lesson_id']}")
                primaries.add(row["lesson_id"])
    return plan


def batch_rows(rows):
    batch, size = [], 2
    for row in rows:
        row_size = len(json.dumps(row, ensure_ascii=False).encode("utf-8"))
        if batch and (len(batch) >= 100 or size + 2 + row_size > 512 * 1024):
            yield batch
            batch, size = [], 2
        size += row_size + (2 if batch else 0)
        batch.append(row)
    if batch:
        yield batch


class SupabaseRest:
    def __init__(self, url, key):
        parsed = urlparse(url)
        if parsed.scheme != "https" and not (parsed.scheme == "http" and parsed.hostname in ("localhost", "127.0.0.1")):
            raise ValueError("SUPABASE_URL must use HTTPS (or local HTTP)")
        if not parsed.netloc or parsed.username or parsed.password or parsed.query or parsed.fragment:
            raise ValueError("Invalid SUPABASE_URL")
        self.base = url.rstrip("/") + "/rest/v1/"
        self.key = key

    def request(self, table, query, method="GET", rows=None, extra_headers=None):
        if table not in COLUMNS:
            raise ValueError("Forbidden table")
        headers = {"apikey": self.key, "Authorization": "Bearer " + self.key, "Content-Type": "application/json"}
        headers.update(extra_headers or {})
        body = json.dumps(rows, ensure_ascii=False).encode() if rows is not None else None
        request = Request(self.base + table + "?" + urlencode(query), data=body, headers=headers, method=method)
        for attempt in range(3):
            try:
                with urlopen(request, timeout=120) as response:
                    raw = response.read()
                    return json.loads(raw) if raw else None
            except HTTPError as exc:
                exc.close()
                if exc.code not in (429, 502, 503, 504) or attempt == 2:
                    raise RuntimeError(f"Supabase {table}: HTTP {exc.code}") from None
            except (URLError, TimeoutError, ConnectionError):
                if attempt == 2:
                    raise
            time.sleep((1, 3)[attempt])

    def existing(self):
        snapshot = {}
        for table in COLUMNS:
            rows, offset = [], 0
            while True:
                query = {"select": COLUMNS[table].replace(" ", ","), "order": ",".join(KEYS[table]), "offset": offset, "limit": 500}
                if table == "flashcards":
                    query["owner_id"] = "is.null"
                batch = self.request(table, query)
                rows.extend(batch)
                if len(batch) < 500:
                    break
                offset += len(batch)
            snapshot[table] = rows
        return snapshot

    def apply(self, plan):
        for table, entry in plan.items():
            if table not in COLUMNS:
                raise ValueError("Forbidden table")
            if table == "flashcards":
                if any(row.get("owner_id") is not None for row in entry["rows"]):
                    raise ValueError("Refusing to touch a personal flashcard")
                for batch in batch_rows(entry["rows"]):
                    self.request(table, {"on_conflict": "id"}, "POST", batch,
                                 {"Prefer": "resolution=ignore-duplicates,return=minimal"})
                for row in entry["rows"]:
                    changed = self.request(table, {"id": "eq." + row["id"], "owner_id": "is.null"}, "PATCH", row,
                                           {"Prefer": "return=representation"})
                    if not isinstance(changed, list) or len(changed) != 1:
                        raise RuntimeError("Shared flashcard changed ownership; stopped without editing personal card")
                continue
            if table == "lesson_videos":
                for role_rows in (
                    [row for row in entry["rows"] if row.get("role") != "primary"],
                    [row for row in entry["rows"] if row.get("role") == "primary"],
                ):
                    groups = {}
                    for row in role_rows:
                        groups.setdefault(tuple(sorted(row)), []).append(row)
                    for rows in groups.values():
                        for batch in batch_rows(rows):
                            self.request(table, {"on_conflict": ",".join(KEYS[table])}, "POST", batch,
                                         {"Prefer": "resolution=merge-duplicates,return=minimal"})
                continue
            groups = {}
            for row in entry["rows"]:
                groups.setdefault(tuple(sorted(row)), []).append(row)
            for rows in groups.values():
                for batch in batch_rows(rows):
                    self.request(table, {"on_conflict": ",".join(KEYS[table])}, "POST", batch,
                                 {"Prefer": "resolution=merge-duplicates,return=minimal"})


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", type=Path, default=ROOT)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--dry-run", action="store_true")
    mode.add_argument("--apply", action="store_true")
    parser.add_argument("--existing", type=Path)
    parser.add_argument("--write-snapshot", type=Path)
    args = parser.parse_args()
    errors, authored = [], []
    for folder in sorted((args.root / "data/processed/content").glob("module-*")):
        paths = sorted(folder.glob("*.json"))
        if not paths:
            continue
        failures, _ = validate_module(args.root, int(folder.name.removeprefix("module-")),
                                      lesson_slugs=[path.stem for path in paths], strict=None)
        errors.extend(f"{folder.name}: {failure}" for failure in failures)
        authored.extend(read_json(path) for path in paths)
    if errors:
        raise ValueError("Content validation failed: " + "; ".join(errors))
    manifest = read_json(args.root / "data/processed/courses.json")
    videos_path = args.root / "data/processed/videos.json"
    if videos_path.is_file():
        mapping = build_mapping(manifest, authored, read_json(videos_path))
    else:
        mapping = build_mapping(manifest, authored)
    client = None
    if args.apply:
        url, key = os.environ.get("SUPABASE_URL"), os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
        if not url or not key:
            raise ValueError("--apply requires SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY")
        client = SupabaseRest(url, key)
        existing = client.existing()
    else:
        existing = read_json(args.existing) if args.existing else {}
    plan = plan_sync(mapping, existing)
    print("APPLY" if args.apply else "DRY RUN: offline; comparison=" + (str(args.existing) if args.existing else "empty target assumption"))
    for table, entry in plan.items():
        print(f"{table}: inserts={entry['inserts']} updates={entry['updates']} unchanged={entry['unchanged']}")
    if args.write_snapshot:
        target = args.write_snapshot.resolve()
        if not target.is_relative_to((args.root / "data").resolve()):
            raise ValueError("Snapshot must remain under ignored data/")
        projected = {}
        for table, rows in mapping.items():
            merged = {tuple(row[k] for k in KEYS[table]): row for row in existing.get(table, [])}
            for row in rows:
                key = tuple(row[k] for k in KEYS[table])
                merged[key] = {**merged.get(key, {}), **row}
            projected[table] = list(merged.values())
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(json.dumps(projected, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    if client:
        client.apply(plan)
    return 0


if __name__ == "__main__":
    sys.exit(main())
