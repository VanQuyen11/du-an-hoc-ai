import argparse
import json
import os
from pathlib import Path
import sys
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlparse
from urllib.request import Request, urlopen

from validate_content import ROOT, read_json, validate_module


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


def build_mapping(manifest, authored):
    mapping = {table: [] for table in COLUMNS}
    index = {lesson["id"]: lesson for lesson in authored}
    if len(index) != len(authored) or set(index) - {l["id"] for l in manifest["lessons"]}:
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
