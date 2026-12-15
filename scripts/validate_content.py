import argparse
from collections import defaultdict
from copy import deepcopy
import json
from pathlib import Path
import re
import sys
import unicodedata
import uuid

from content_markdown import validate_markdown


ROOT = Path(__file__).resolve().parents[1]
SCHEMA = json.loads(Path(__file__).with_name("content_schema.json").read_text(encoding="utf-8"))
LEGACY_SCHEMA = deepcopy(SCHEMA)
LEGACY_SCHEMA["required"].remove("content_version")
LEGACY_SCHEMA["properties"]["content_version"] = {"const": 2}
LEGACY_SCHEMA["properties"]["quiz"]["properties"]["questions"].update(minItems=0, maxItems=8)
LEGACY_SCHEMA["properties"]["flashcards"].update(minItems=0, maxItems=10)


def read_json(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def schema_errors(value, schema=None, path="$", root=None):
    schema = SCHEMA if schema is None else schema
    root = schema if root is None else root
    if "$ref" in schema:
        target = root
        for part in schema["$ref"].removeprefix("#/").split("/"):
            target = target[part]
        return schema_errors(value, target, path, root)
    errors = []
    types = {"object": lambda v: isinstance(v, dict), "array": lambda v: isinstance(v, list),
             "string": lambda v: isinstance(v, str), "integer": lambda v: type(v) is int,
             "boolean": lambda v: type(v) is bool, "null": lambda v: v is None}
    expected = schema.get("type", list(types))
    expected = [expected] if isinstance(expected, str) else expected
    if not any(types[k](value) for k in expected):
        return [f"{path}: expected {expected}"]
    if "enum" in schema and value not in schema["enum"]:
        errors.append(f"{path}: invalid enum value")
    if "const" in schema and value != schema["const"]:
        errors.append(f"{path}: invalid constant")
    if isinstance(value, dict):
        for key in schema.get("required", []):
            if key not in value:
                errors.append(f"{path}.{key}: required")
        properties = schema.get("properties", {})
        if schema.get("additionalProperties") is False:
            errors.extend(f"{path}.{key}: unknown field" for key in value.keys() - properties.keys())
        for key in value.keys() & properties.keys():
            errors.extend(schema_errors(value[key], properties[key], f"{path}.{key}", root))
    if isinstance(value, (list, str)):
        low, high = ("minItems", "maxItems") if isinstance(value, list) else ("minLength", "maxLength")
        if len(value) < schema.get(low, 0) or len(value) > schema.get(high, float("inf")):
            errors.append(f"{path}: length outside schema bounds")
    if isinstance(value, list):
        if schema.get("uniqueItems") and len({json.dumps(v, sort_keys=True) for v in value}) != len(value):
            errors.append(f"{path}: duplicate items")
        for i, item in enumerate(value):
            errors.extend(schema_errors(item, schema.get("items", {}), f"{path}[{i}]", root))
    if isinstance(value, str):
        if re.search(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", value):
            errors.append(f"{path}: invalid control character")
        if "pattern" in schema and not re.search(schema["pattern"], value):
            errors.append(f"{path}: invalid pattern")
        if schema.get("format") == "uuid":
            try:
                uuid.UUID(value)
            except ValueError:
                errors.append(f"{path}: invalid UUID")
    if type(value) is int and value < schema.get("minimum", -float("inf")):
        errors.append(f"{path}: below minimum")
    return errors


def words(text):
    return re.findall(r"\w+", unicodedata.normalize("NFC", text).casefold())


def longest_copy(text, source_text):
    target, source = words(text), words(source_text)
    positions = defaultdict(list)
    for j, word in enumerate(source):
        positions[word].append(j)
    previous, longest = {}, 0
    for word in target:
        current = {j: previous.get(j - 1, 0) + 1 for j in positions[word]}
        longest = max(longest, max(current.values(), default=0))
        previous = current
    return longest


def empty_fields(lesson):
    keys = ("summary", "objectives", "prerequisites", "difficulty", "estimated_minutes", "content_md", "key_takeaways")
    missing = [key for key in keys if not lesson[key]]
    if not lesson["quiz"]["questions"]:
        missing.append("quiz.questions")
    if not lesson["flashcards"]:
        missing.append("flashcards")
    return missing


def validate_lesson(lesson, manifest, extracted, strict=None, execute=True, scratch_root=None):
    round3 = lesson.get("content_version", 2) == 3 if strict is None else strict
    errors = schema_errors(lesson, SCHEMA if round3 else LEGACY_SCHEMA)
    if errors:
        return errors, {"slug": lesson.get("slug", "?"), "longest_copy": 0}
    docs = {d["id"]: d for d in manifest["documents"]}
    lessons = {l["id"]: l for l in manifest["lessons"]}
    modules = {m["id"]: m for m in manifest["modules"]}
    original = lessons.get(lesson["id"])
    if original is None or any(lesson[k] != original[k] for k in ("module_id", "slug", "title", "position")):
        errors.append("Lesson identity differs from course manifest")
    expected_sources = [{k: s[k] for k in ("document_id", "page_start", "page_end")}
                        for s in manifest["lesson_sources"] if s["lesson_id"] == lesson["id"]]
    if lesson["sources"] != expected_sources:
        errors.append("Lesson sources differ from course manifest")
    for prerequisite in lesson["prerequisites"]:
        current_module = modules.get(lesson["module_id"], {})
        earlier = [l for l in manifest["lessons"] if l["slug"] == prerequisite and
                   modules[l["module_id"]]["course_id"] == current_module.get("course_id") and
                   (modules[l["module_id"]]["position"], l["position"]) < (current_module.get("position", 0), lesson["position"])]
        if len(earlier) != 1:
            errors.append(f"Prerequisite is not an unambiguous earlier lesson: {prerequisite}")
    citations = lesson["sources"] + [q["source"] for q in lesson["quiz"]["questions"]] + [c["source"] for c in lesson["flashcards"]]
    citations.extend(item["source"] for item in lesson.get("omitted_sections", []))
    for citation in citations:
        doc = docs.get(citation["document_id"])
        start, end = citation["page_start"], citation["page_end"]
        if not doc or not doc.get("page_count") or not 1 <= start <= end <= doc["page_count"]:
            errors.append(f"Page bounds invalid: {citation}")
        if not any(s["document_id"] == citation["document_id"] and s["page_start"] <= start <= end <= s["page_end"] for s in lesson["sources"]):
            errors.append(f"Citation outside lesson sources: {citation}")
    ids = [lesson["id"], lesson["quiz"]["id"]]
    for question in lesson["quiz"]["questions"]:
        count = sum(o["is_correct"] for o in question["options"])
        if count < 1 or (question["type"] in ("single", "true_false") and count != 1):
            errors.append(f"Correct option rules violated: {question['id']}")
        if question["type"] == "true_false" and (len(question["options"]) != 2 or {o["label"] for o in question["options"]} != {"Đúng", "Sai"}):
            errors.append(f"True/false must have exactly Đúng/Sai: {question['id']}")
        ids.extend([question["id"], *[o["id"] for o in question["options"]]])
    ids.extend(c["id"] for c in lesson["flashcards"])
    if len(ids) != len(set(ids)):
        errors.append("Duplicate content IDs")
    for key, low in (("objectives", 3), ("key_takeaways", 3), ("flashcards", 5)):
        if lesson[key] and len(lesson[key]) < low:
            errors.append(f"Insufficient {key}")
    if lesson["quiz"]["questions"] and len(lesson["quiz"]["questions"]) < 5:
        errors.append("Insufficient quiz questions")
    if sorted(lesson["empty_fields"]) != sorted(empty_fields(lesson)):
        errors.append("empty_fields does not describe actual empty fields")
    text = lesson["content_md"]
    metrics = {"words": len(words(text))}
    if round3:
        failures, metrics = validate_markdown(lesson, docs, words, execute=execute, scratch_root=scratch_root)
        errors.extend(failures)
        if sum(q.get("scenario", False) for q in lesson["quiz"]["questions"]) < 2:
            errors.append("Quiz requires at least 2 scenario questions")
    else:
        sections = re.split(r"(?m)^#{1,6} ", text)
        for section in filter(str.strip, sections):
            if not re.search(r"(?m)^Nguồn: .+, tr\. \d+–\d+\s*$", section.rstrip()):
                errors.append("Every section must end with a source citation")
        for title, start, end in re.findall(r"(?m)^Nguồn: (.+), tr\. (\d+)–(\d+)\s*$", text):
            if not any(docs[s["document_id"]]["title"] == title and s["page_start"] <= int(start) <= int(end) <= s["page_end"] for s in lesson["sources"] if s["document_id"] in docs):
                errors.append(f"Invalid markdown citation: {title}, {start}–{end}")
    copy_text = "\n".join([lesson["summary"], *lesson["objectives"], text, *lesson["key_takeaways"],
                            *[q["prompt"] + " " + q["explanation"] + " " + " ".join(o["label"] for o in q["options"]) for q in lesson["quiz"]["questions"]],
                            *[c["front"] + " " + c["back"] for c in lesson["flashcards"]]])
    longest = 0
    for source in lesson["sources"]:
        pages = {c["page_number"]: c["text"] for c in extracted.get(source["document_id"], {}).get("chunks", [])}
        missing = [p for p in range(source["page_start"], source["page_end"] + 1) if p not in pages or not pages[p].strip()]
        if missing:
            errors.append(f"Missing extracted source pages: {missing}")
        raw = "\n".join(pages.get(p, "") for p in range(source["page_start"], source["page_end"] + 1))
        clean = re.sub(r"(?m)^\s*Code4Life Technology[^\n]*|^\s*Code4Life®\s+\d+[^\n]*", " ", raw)
        clean = re.sub(r"Code4Life(?:®| Technology)?|Technology", " ", clean)
        longest = max(longest, longest_copy(copy_text, raw), longest_copy(copy_text, clean))
    if longest > 40:
        errors.append(f"Copied run exceeds 40 words: {longest}")
    return errors, {"slug": lesson["slug"], "content_version": 3 if round3 else 2, **metrics,
                    "questions": len(lesson["quiz"]["questions"]), "scenario_questions": sum(q.get("scenario", False) for q in lesson["quiz"]["questions"]),
                    "flashcards": len(lesson["flashcards"]), "empty_fields": lesson["empty_fields"],
                    "omitted_sections": [item["title"] for item in lesson.get("omitted_sections", [])], "longest_copy": longest}


def select_module_lessons(manifest, module_number, lesson_slugs=None):
    modules = [m for m in manifest["modules"] if m["position"] == module_number]
    if module_number < 1 or len(modules) != 1:
        raise ValueError(f"Module {module_number} must identify exactly one module")
    module = modules[0]
    lessons = sorted((l for l in manifest["lessons"] if l["module_id"] == module["id"]), key=lambda l: l["position"])
    if isinstance(lesson_slugs, str):
        lesson_slugs = [part.strip() for part in lesson_slugs.split(",")]
    if lesson_slugs is not None:
        if not lesson_slugs or len(lesson_slugs) != len(set(lesson_slugs)) or set(lesson_slugs) - {l["slug"] for l in lessons}:
            raise ValueError("--lessons must list distinct slugs belonging to the selected module")
        lessons = [l for l in lessons if l["slug"] in lesson_slugs]
    return module, lessons


def content_ids(lesson):
    return [lesson["id"], lesson["quiz"]["id"], *[q["id"] for q in lesson["quiz"]["questions"]],
            *[o["id"] for q in lesson["quiz"]["questions"] for o in q["options"]], *[c["id"] for c in lesson["flashcards"]]]


def validate_module(root=ROOT, module_number=1, lesson_slugs=None, strict=True):
    manifest = read_json(root / "data/processed/courses.json")
    _, lessons = select_module_lessons(manifest, module_number, lesson_slugs)
    folder = root / "data/processed/content" / f"module-{module_number:02d}"
    paths = [folder / (l["slug"] + ".json") for l in lessons]
    errors, reports, extracted, all_ids = [], [], {}, set()
    for path in paths:
        if not path.is_file():
            errors.append(f"Missing authored lesson: {path.name}")
            continue
        lesson = read_json(path)
        if lesson.get("slug") != path.stem:
            errors.append(f"Lesson slug does not match filename: {path.name}")
        for source in lesson.get("sources", []):
            doc_id = source["document_id"]
            if doc_id not in extracted:
                extracted[doc_id] = read_json(root / "data/extracted" / f"{doc_id}.json")
        failures, report = validate_lesson(lesson, manifest, extracted, strict=strict, scratch_root=root / "data/lesson-example-runs")
        errors.extend(f"{path.name}: {failure}" for failure in failures)
        if not failures:
            identifiers = content_ids(lesson)
            if all_ids.intersection(identifiers):
                errors.append(f"{path.name}: IDs collide with another lesson")
            all_ids.update(identifiers)
        reports.append(report)
    reports.sort(key=lambda r: next((l["position"] for l in manifest["lessons"] if l["slug"] == r["slug"]), 0))
    return errors, reports


def validate_pilot(root=ROOT):
    return validate_module(root, module_number=1, strict=None)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", type=Path, default=ROOT)
    parser.add_argument("--report", type=Path)
    parser.add_argument("--module", type=int, default=1)
    parser.add_argument("--lessons")
    args = parser.parse_args()
    errors, reports = validate_module(args.root, args.module, args.lessons)
    for report in reports:
        print(json.dumps(report, ensure_ascii=False))
    for error in errors:
        print(error, file=sys.stderr)
    summary = {"lessons": len(reports), "questions": sum(r.get("questions", 0) for r in reports),
               "flashcards": sum(r.get("flashcards", 0) for r in reports),
               "longest_copy": max((r["longest_copy"] for r in reports), default=0), "failures": len(errors)}
    print(json.dumps(summary, ensure_ascii=False))
    if args.report:
        destination = args.report.resolve()
        if not destination.is_relative_to((args.root / "data").resolve()):
            raise ValueError("Validation report must remain under data/")
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_text(json.dumps({"summary": summary, "lessons": reports, "errors": errors}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return bool(errors)


if __name__ == "__main__":
    sys.exit(main())
