import argparse
import hashlib
import json
import math
from pathlib import Path
import re
import sys
import time
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen
import uuid

from backup_common import local_environment
from sync_to_supabase import NAMESPACE, SupabaseRest, batch_rows


ROOT = Path(__file__).resolve().parents[1]
MODEL = "gemini-embedding-001"
DIMENSIONS = 768


def split_markdown(content):
    if not isinstance(content, str) or not content.strip():
        return []
    sections, start, heading, fence = [], 0, "", None
    offset = 0
    for line in content.splitlines(keepends=True):
        marker = re.match(r"^ {0,3}(`{3,}|~{3,})", line)
        if marker:
            value = marker[1]
            if fence is None:
                fence = value
            elif value[0] == fence[0] and len(value) >= len(fence) and not line[marker.end():].strip():
                fence = None
        match = re.match(r"^ {0,3}#{2,3}\s+(.+?)\s*#*\s*$", line) if fence is None else None
        if match:
            if content[start:offset].strip():
                sections.append((heading, content[start:offset]))
            start, heading = offset, match[1][:500]
        offset += len(line)
    if content[start:].strip():
        sections.append((heading, content[start:]))
    merged = []
    for heading, text in sections:
        if merged and len(re.findall(r"\S+", merged[-1][1])) < 300 and len(re.findall(r"\S+", merged[-1][1] + text)) <= 600:
            old_heading, old_text = merged[-1]
            merged[-1] = (old_heading or heading, old_text + text)
        else:
            merged.append((heading, text))
    result = []
    for heading, text in merged:
        words = list(re.finditer(r"\S+", text))
        count = max(1, math.ceil(len(words) / 600))
        for index in range(count):
            first = index * len(words) // count
            last = (index + 1) * len(words) // count
            excerpt = text[words[first].start():words[last - 1].end()]
            if len(excerpt) > 20000:
                raise ValueError("Chunk exceeds 20000 characters")
            result.append({"position": len(result), "heading": heading, "text": excerpt})
    return result


def load_lessons(root):
    base = (Path(root) / "data/processed/content").resolve()
    lessons, seen = [], set()
    for path in sorted(base.glob("module-*/*.json")):
        if not path.resolve().is_relative_to(base):
            raise ValueError("Authored content must remain under data/processed/content")
        lesson = json.loads(path.read_text(encoding="utf-8-sig"))
        lesson_id = str(uuid.UUID(lesson["id"]))
        if lesson_id in seen:
            raise ValueError("Duplicate lesson id")
        seen.add(lesson_id)
        content = lesson.get("content_md")
        chunks = split_markdown(content)
        if not chunks:
            continue
        for chunk in chunks:
            chunk["id"] = str(uuid.uuid5(NAMESPACE, f"lesson-chunk:{lesson_id}:{chunk['position']}"))
        lessons.append({"id": lesson_id, "content_md": content, "chunks": chunks})
    if not lessons:
        raise ValueError("No authored lessons in data/processed/content/module-*/")
    return lessons


def http_json(request, opener=urlopen, sleep=time.sleep, attempts=5):
    for attempt in range(attempts):
        try:
            with opener(request, timeout=60) as response:
                raw = response.read()
                return json.loads(raw) if raw else None
        except HTTPError as exc:
            status = exc.code
            retry_after = exc.headers.get("Retry-After") if exc.headers else None
            exc.close()
            if (status != 429 and not 500 <= status <= 599) or attempt == attempts - 1:
                raise RuntimeError(f"HTTP {status}; indexing stopped") from None
            delay = min(120, int(retry_after)) if retry_after and retry_after.isdigit() else 5 * 2 ** attempt
        except (URLError, TimeoutError, ConnectionError):
            if attempt == attempts - 1:
                raise RuntimeError("Network unavailable; indexing stopped") from None
            delay = 5 * 2 ** attempt
        sleep(delay)


def valid_vector(values):
    return (isinstance(values, list) and len(values) == DIMENSIONS
            and all(type(value) in (int, float) and math.isfinite(value) for value in values)
            and any(value != 0 for value in values))


class Embedder:
    def __init__(self, key, cache, opener=urlopen, sleep=time.sleep, clock=time.monotonic, interval=6.1):
        if not key:
            raise ValueError("GEMINI_API_KEY is required for --apply")
        if interval < 6.1 or not math.isfinite(interval):
            raise ValueError("Request interval must be at least 6.1 seconds")
        self.key, self.cache, self.opener = key, Path(cache), opener
        self.sleep, self.clock, self.interval, self.last = sleep, clock, interval, None

    def embed(self, chunk):
        body = {"model": "models/" + MODEL, "content": {"parts": [{"text": chunk["text"]}]},
                "title": chunk["heading"], "taskType": "RETRIEVAL_DOCUMENT", "outputDimensionality": DIMENSIONS}
        payload = json.dumps(body, ensure_ascii=False, sort_keys=True).encode("utf-8")
        digest = hashlib.sha256(payload).hexdigest()
        path = self.cache / (digest + ".json")
        if path.is_file():
            try:
                cached = json.loads(path.read_text(encoding="utf-8"))
                if valid_vector(cached):
                    return cached
            except (ValueError, OSError):
                pass
        if self.last is not None:
            self.sleep(max(0, self.interval - (self.clock() - self.last)))
        request = Request(f"https://generativelanguage.googleapis.com/v1beta/models/{MODEL}:embedContent",
                          data=payload, headers={"Content-Type": "application/json", "x-goog-api-key": self.key}, method="POST")
        try:
            result = http_json(request, self.opener, lambda delay: self.sleep(max(self.interval, delay)))
        finally:
            self.last = self.clock()
        values = result.get("embedding", {}).get("values") if isinstance(result, dict) else None
        if not valid_vector(values):
            raise ValueError("Invalid Gemini embedding")
        norm = math.hypot(*values)
        if not math.isfinite(norm) or norm == 0:
            raise ValueError("Invalid Gemini embedding norm")
        values = [value / norm for value in values]
        self.cache.mkdir(parents=True, exist_ok=True)
        temporary = path.with_suffix(".tmp")
        temporary.write_text(json.dumps(values), encoding="utf-8")
        temporary.replace(path)
        return values


class SearchRest(SupabaseRest):
    def __init__(self, url, key, opener=urlopen, sleep=time.sleep):
        super().__init__(url, key)
        self.opener, self.sleep = opener, sleep

    def replace(self, lesson, chunks):
        payload = {"p_lesson_id": lesson["id"], "p_content_md": lesson["content_md"], "p_chunks": chunks}
        request = Request(self.base + "rpc/replace_lesson_chunks", data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
                          headers={"apikey": self.key, "Authorization": "Bearer " + self.key,
                                   "Content-Type": "application/json"}, method="POST")
        count = http_json(request, self.opener, self.sleep)
        if count != len(chunks):
            raise RuntimeError("Incomplete lesson replacement")


def build_index(root=ROOT, apply=False, client=None, embedder=None):
    root = Path(root)
    lessons = load_lessons(root)
    count = sum(len(lesson["chunks"]) for lesson in lessons)
    if not apply:
        print(f"DRY RUN: {len(lessons)} lessons, {count} chunks; no HTTP requests or writes")
        return count
    env = local_environment(root)
    if client is None:
        if not env.get("SUPABASE_URL") or not env.get("SUPABASE_SERVICE_ROLE_KEY"):
            raise ValueError("--apply requires SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY")
        client = SearchRest(env["SUPABASE_URL"], env["SUPABASE_SERVICE_ROLE_KEY"])
    if embedder is None:
        embedder = Embedder(env.get("GEMINI_API_KEY"), root / "data/search_index/cache")
    for lesson in lessons:
        chunks = [{**chunk, "embedding": embedder.embed(chunk)} for chunk in lesson["chunks"]]
        batches = list(batch_rows(chunks))
        if len(batches) > 1:
            raise ValueError("Lesson index exceeds the safe replacement payload size")
        client.replace(lesson, chunks)
    print(f"APPLY: {len(lessons)} lessons, {count} chunks replaced atomically per lesson")
    return count


def main():
    parser = argparse.ArgumentParser()
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--dry-run", action="store_true")
    mode.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    try:
        build_index(apply=args.apply)
    except (ValueError, RuntimeError, OSError, KeyError) as exc:
        print(f"Indexing failed: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
