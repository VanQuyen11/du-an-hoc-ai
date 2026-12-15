from copy import deepcopy
from io import BytesIO
import json
from pathlib import Path
import shutil
import sys
import uuid
from urllib.error import HTTPError, URLError

import pytest


sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
from author_content import stable_id
from sync_to_supabase import COLUMNS, SupabaseRest, build_mapping, main as sync_main, plan_sync
from validate_content import empty_fields, longest_copy, schema_errors, validate_lesson


def uid(name):
    return str(uuid.uuid5(uuid.NAMESPACE_URL, "content-test:" + name))


@pytest.fixture
def content_fixture():
    source = {"document_id": uid("document"), "page_start": 2, "page_end": 3}
    lesson = {
        "id": uid("lesson"), "module_id": uid("module"), "slug": "first", "title": "First", "position": 1,
        "summary": "Tóm tắt. Giải thích thêm.", "objectives": ["A", "B", "C"], "prerequisites": [],
        "difficulty": "beginner", "estimated_minutes": 1, "key_takeaways": ["D", "E", "F"],
        "content_md": "## Chủ đề\n\nDiễn đạt mới.\n\nNguồn: Tài liệu, tr. 2–3", "sources": [source],
        "quiz": {"id": uid("quiz"), "title": "Practice", "kind": "practice", "questions": []},
        "flashcards": [], "empty_fields": ["prerequisites"],
    }
    for i in range(5):
        lesson["quiz"]["questions"].append({"id": uid(f"q{i}"), "type": "single", "prompt": f"Câu hỏi {i}",
            "explanation": "Giải thích.", "difficulty": "beginner", "source": deepcopy(source),
            "options": [{"id": uid(f"q{i}o0"), "label": "Lựa chọn một", "is_correct": True},
                        {"id": uid(f"q{i}o1"), "label": "Lựa chọn hai", "is_correct": False}]})
        lesson["flashcards"].append({"id": uid(f"c{i}"), "front": f"Mặt trước {i}", "back": "Mặt sau.", "source": deepcopy(source)})
    manifest = {"courses": [{"id": uid("course"), "slug": "course", "title": "Course"}],
                "modules": [{"id": uid("module"), "course_id": uid("course"), "position": 1, "slug": "module", "title": "Module"}],
                "documents": [{"id": uid("document"), "title": "Tài liệu", "page_count": 3, "shareable": True,
                               "storage_path": "raw/private.pdf", "sha256": "a" * 64, "mime_type": "application/pdf", "size_bytes": 100}],
                "lessons": [{k: deepcopy(v) for k, v in lesson.items() if k not in ("sources", "quiz", "flashcards", "empty_fields")}],
                "lesson_sources": [{"lesson_id": lesson["id"], **source}], "videos": [], "lesson_videos": []}
    extracted = {uid("document"): {"chunks": [{"page_number": 2, "text": "Văn bản nguồn trang hai."}, {"page_number": 3, "text": "Trang ba đủ để đối chiếu."}]}}
    return lesson, manifest, extracted


def test_valid_content_and_schema(content_fixture):
    lesson, manifest, extracted = content_fixture
    errors, report = validate_lesson(lesson, manifest, extracted)
    assert errors == []
    assert report["questions"] == report["flashcards"] == 5


@pytest.mark.parametrize("count,expected", [(40, False), (41, True)])
def test_copied_run_boundary(content_fixture, count, expected):
    lesson, manifest, extracted = content_fixture
    sequence = " ".join(f"unique{i}" for i in range(count))
    extracted[uid("document")]["chunks"][0]["text"] = sequence
    lesson["content_md"] = f"## Kiểm tra\n\n{sequence}\n\nNguồn: Tài liệu, tr. 2–3"
    errors, report = validate_lesson(lesson, manifest, extracted)
    assert report["longest_copy"] == count
    assert any("Copied run" in e for e in errors) is expected


def test_copy_detection_unicode_case_punctuation_and_repetition():
    assert longest_copy("NGHIÊN, cứu dữ liệu", "nghie\u0302n cứu dữ liệu") == 4
    assert longest_copy("a b a b c d", "x a b c d a b") == 4
    assert longest_copy("alpha NEW beta", "alpha beta") == 1
    assert longest_copy("", "a b") == 0


def test_copy_detection_across_page_boundary_and_in_explanations(content_fixture):
    lesson, manifest, extracted = content_fixture
    sequence = [f"word{i}" for i in range(45)]
    extracted[uid("document")]["chunks"][0]["text"] = " ".join(sequence[:20])
    extracted[uid("document")]["chunks"][1]["text"] = " ".join(sequence[20:])
    lesson["quiz"]["questions"][0]["explanation"] = " ".join(sequence)
    errors, report = validate_lesson(lesson, manifest, extracted)
    assert report["longest_copy"] == 45
    assert any("Copied run" in e for e in errors)


@pytest.mark.parametrize("location", ["sources", "question", "card", "markdown"])
def test_page_bounds_for_every_kind_of_citation(content_fixture, location):
    lesson, manifest, extracted = content_fixture
    if location == "sources":
        lesson["sources"][0]["page_end"] = 4
    elif location == "question":
        lesson["quiz"]["questions"][0]["source"]["page_end"] = 4
    elif location == "card":
        lesson["flashcards"][0]["source"]["page_start"] = 0
    else:
        lesson["content_md"] = lesson["content_md"].replace("2–3", "2–4")
    errors, _ = validate_lesson(lesson, manifest, extracted)
    assert errors
    assert any("Page bounds" in e or "minimum" in e or "markdown citation" in e for e in errors)


def test_in_document_but_outside_lesson_range_rejected(content_fixture):
    lesson, manifest, extracted = content_fixture
    lesson["flashcards"][0]["source"]["page_start"] = 1
    errors, _ = validate_lesson(lesson, manifest, extracted)
    assert any("outside lesson" in e for e in errors)


@pytest.mark.parametrize("kind,correct_count,valid", [("single", 0, False), ("single", 1, True), ("single", 2, False),
    ("multiple", 0, False), ("multiple", 1, True), ("multiple", 2, True),
    ("true_false", 0, False), ("true_false", 1, True), ("true_false", 2, False)])
def test_option_rules(content_fixture, kind, correct_count, valid):
    lesson, manifest, extracted = content_fixture
    question = lesson["quiz"]["questions"][0]
    question["type"] = kind
    for i, option in enumerate(question["options"]):
        option["is_correct"] = i < correct_count
        if kind == "true_false":
            option["label"] = ["Đúng", "Sai"][i]
    errors, _ = validate_lesson(lesson, manifest, extracted)
    assert (not errors) is valid


@pytest.mark.parametrize("prerequisite", ["first", "future", "unknown"])
def test_prerequisite_must_be_earlier(content_fixture, prerequisite):
    lesson, manifest, extracted = content_fixture
    manifest["lessons"].append({**manifest["lessons"][0], "id": uid("future"), "slug": "future", "position": 2})
    lesson["prerequisites"] = [prerequisite]
    lesson["empty_fields"] = []
    errors, _ = validate_lesson(lesson, manifest, extracted)
    assert any("Prerequisite" in e for e in errors)


def test_valid_earlier_prerequisite(content_fixture):
    lesson, manifest, extracted = content_fixture
    previous = {**manifest["lessons"][0], "id": uid("previous"), "slug": "previous", "position": 1}
    lesson["position"] = manifest["lessons"][0]["position"] = 2
    manifest["lessons"].append(previous)
    lesson["prerequisites"], lesson["empty_fields"] = ["previous"], []
    assert validate_lesson(lesson, manifest, extracted)[0] == []


def test_schema_rejects_unknown_fields_wrong_types_and_bad_uuid(content_fixture):
    lesson = content_fixture[0]
    lesson.update(secret="must not be here", estimated_minutes=True, id="bad")
    errors = schema_errors(lesson)
    assert any("unknown field" in e for e in errors)
    assert any("expected" in e for e in errors)
    assert any("UUID" in e for e in errors)


def test_schema_rejects_broken_latex_control_escape(content_fixture):
    lesson = content_fixture[0]
    lesson["content_md"] += "\x07pprox"
    assert any("control character" in e for e in schema_errors(lesson))


def test_unsupported_fields_can_be_empty_but_must_be_recorded(content_fixture):
    lesson, manifest, extracted = content_fixture
    lesson.update(summary="", objectives=[], key_takeaways=[], content_md="", difficulty=None, estimated_minutes=None, flashcards=[])
    lesson["quiz"]["questions"] = []
    lesson["empty_fields"] = empty_fields(lesson)
    assert validate_lesson(lesson, manifest, extracted)[0] == []
    lesson["empty_fields"] = []
    assert any("empty_fields" in e for e in validate_lesson(lesson, manifest, extracted)[0])


def test_missing_source_page_and_forged_document_rejected(content_fixture):
    lesson, manifest, extracted = content_fixture
    extracted[uid("document")]["chunks"].pop()
    assert any("Missing extracted" in e for e in validate_lesson(lesson, manifest, extracted)[0])
    lesson["quiz"]["questions"][0]["source"]["document_id"] = uid("unknown")
    assert any("Page bounds" in e for e in validate_lesson(lesson, manifest, extracted)[0])


def test_dry_run_mapping_stable_ids_and_never_user_tables(content_fixture):
    lesson, manifest, _ = content_fixture
    mapping = build_mapping(manifest, [lesson])
    assert set(mapping) == set(COLUMNS)
    assert not set(mapping) & {"profiles", "invitations", "learning_progress", "notes", "quiz_attempts", "quiz_answers", "flashcard_reviews"}
    assert all(c["owner_id"] is None for c in mapping["flashcards"])
    assert all(d["shareable"] is False for d in mapping["documents"])
    assert mapping == build_mapping(deepcopy(manifest), deepcopy([lesson]))
    assert mapping["lessons"][0]["id"] == lesson["id"]
    assert mapping["questions"][0]["id"] == lesson["quiz"]["questions"][0]["id"]
    assert stable_id("quiz:" + lesson["id"] + ":practice") == stable_id("quiz:" + lesson["id"] + ":practice")
    assert all(set(row) <= set(COLUMNS[table].split()) for table, rows in mapping.items() for row in rows)


def test_sync_idempotent_second_run_and_updates(content_fixture):
    lesson, manifest, _ = content_fixture
    mapping = build_mapping(manifest, [lesson])
    first = plan_sync(mapping, {})
    assert sum(p["inserts"] for p in first.values()) == sum(map(len, mapping.values()))
    assert all(p["updates"] == 0 for p in first.values())
    second = plan_sync(mapping, deepcopy(mapping))
    assert all(p["inserts"] == p["updates"] == 0 and not p["rows"] for p in second.values())
    changed = deepcopy(mapping)
    changed["lessons"][0]["summary"] = "Changed teaching text."
    third = plan_sync(changed, mapping)
    assert third["lessons"]["updates"] == 1
    assert third["lessons"]["inserts"] == 0


def test_sync_never_exposes_raw_extraction_from_unauthored_lessons(content_fixture):
    lesson, manifest, _ = content_fixture
    raw = {**manifest["lessons"][0], "id": uid("unwritten"), "slug": "unwritten", "position": 2,
           "content_md": "PRIVATE VERBATIM RAW SOURCE"}
    manifest["lessons"].append(raw)
    result = build_mapping(manifest, [lesson])
    assert "content_md" not in result["lessons"][1]
    assert "PRIVATE VERBATIM" not in json.dumps(result)


def test_unauthored_lessons_preserve_remote_teaching_and_batches_have_uniform_columns(content_fixture, monkeypatch):
    lesson, manifest, _ = content_fixture
    manifest["lessons"].append({**manifest["lessons"][0], "id": uid("later"), "slug": "later", "position": 2,
                                "content_md": "Raw extraction must never be uploaded"})
    mapping = build_mapping(manifest, [lesson])
    existing = deepcopy(mapping)
    existing["lessons"][1]["content_md"] = "Already authored on the server"
    existing["lessons"][1]["summary"] = "Preserve this too"
    assert plan_sync(mapping, existing)["lessons"]["updates"] == 0
    client = SupabaseRest("https://project.invalid", "placeholder")
    batches = []
    monkeypatch.setattr(client, "request", lambda table, query, method, rows, headers: batches.append(rows))
    client.apply({"lessons": plan_sync(mapping, {})["lessons"]})
    assert len(batches) == 2
    assert all(len({tuple(sorted(row)) for row in rows}) == 1 for rows in batches)
    assert all("Raw extraction" not in json.dumps(rows) for rows in batches)


@pytest.mark.parametrize("table", ["lessons", "flashcards"])
@pytest.mark.parametrize("texts,expected", [
    (["small"] * 101, [100, 1]),
    (["\u1ec7" * (80 * 1024)] * 3, [2, 1]),
    (["small", "x" * (512 * 1024), "small"], [1, 1, 1]),
    ([], []),
])
def test_apply_batches_by_serialized_bytes_and_count(monkeypatch, table, texts, expected):
    field = "front" if table == "flashcards" else "content_md"
    rows = [{"id": uid(f"batch{i}"), field: text} for i, text in enumerate(texts)]
    if table == "flashcards":
        for row in rows:
            row["owner_id"] = None
    client = SupabaseRest("https://project.invalid", "placeholder")
    calls = []
    def request(table, query, method, rows, headers):
        calls.append((method, rows, headers))
        return [rows] if method == "PATCH" else None
    monkeypatch.setattr(client, "request", request)
    client.apply({table: {"rows": rows}})
    batches = [batch for method, batch, _ in calls if method == "POST"]
    assert [len(batch) for batch in batches] == expected
    assert [row for batch in batches for row in batch] == rows
    for batch in batches:
        assert len(batch) <= 100
        assert len(json.dumps(batch, ensure_ascii=False).encode("utf-8")) <= 512 * 1024 or len(batch) == 1
    if table == "flashcards":
        assert [row for method, row, _ in calls if method == "PATCH"] == rows
        assert all(headers["Prefer"].startswith("resolution=ignore-duplicates")
                   for method, _, headers in calls if method == "POST")


@pytest.mark.parametrize("method", ["POST", "PATCH"])
@pytest.mark.parametrize("failures", [2, 3])
@pytest.mark.parametrize("error", [
    URLError(TimeoutError("The write operation timed out")),
    TimeoutError("timed out"),
    ConnectionResetError("connection reset"),
    HTTPError("https://project.invalid", 429, "rate limited", {}, None),
    HTTPError("https://project.invalid", 502, "bad gateway", {}, None),
    HTTPError("https://project.invalid", 503, "unavailable", {}, None),
    HTTPError("https://project.invalid", 504, "gateway timeout", {}, None),
])
def test_request_retries_transient_errors_with_limit(monkeypatch, method, failures, error):
    import sync_to_supabase as sync
    client = SupabaseRest("https://project.invalid", "placeholder")
    calls, sleeps = [], []
    def urlopen(request, timeout):
        calls.append((request, timeout))
        if len(calls) <= failures:
            raise error
        return BytesIO(b"[]")
    monkeypatch.setattr(sync, "urlopen", urlopen)
    monkeypatch.setattr(sync.time, "sleep", sleeps.append)
    rows = [{"id": uid("retry")}]
    if failures == 3:
        expected_error = RuntimeError if isinstance(error, HTTPError) else type(error)
        with pytest.raises(expected_error):
            client.request("lessons", {"on_conflict": "id"}, method, rows,
                           {"Prefer": "resolution=merge-duplicates,return=minimal"})
    else:
        assert client.request("lessons", {"on_conflict": "id"}, method, rows,
                              {"Prefer": "resolution=merge-duplicates,return=minimal"}) == []
    assert len(calls) == 3
    assert all(timeout == 120 for _, timeout in calls)
    assert all(request is calls[0][0] for request, _ in calls)
    assert calls[0][0].data == json.dumps(rows, ensure_ascii=False).encode("utf-8")
    assert calls[0][0].get_method() == method
    assert calls[0][0].get_header("Prefer") == "resolution=merge-duplicates,return=minimal"
    assert sleeps == [1, 3]


def test_request_does_not_retry_http_400(monkeypatch):
    import sync_to_supabase as sync
    calls, sleeps = [], []
    def urlopen(request, timeout):
        calls.append(request)
        raise HTTPError(request.full_url, 400, "bad request", {}, None)
    monkeypatch.setattr(sync, "urlopen", urlopen)
    monkeypatch.setattr(sync.time, "sleep", sleeps.append)
    with pytest.raises(RuntimeError, match="Supabase lessons: HTTP 400"):
        SupabaseRest("https://project.invalid", "placeholder").request("lessons", {})
    assert len(calls) == 1
    assert sleeps == []


def test_sync_refuses_personal_card_collision_and_forbidden_tables(content_fixture):
    lesson, manifest, _ = content_fixture
    mapping = build_mapping(manifest, [lesson])
    existing = {"flashcards": [{**mapping["flashcards"][0], "owner_id": uid("person")}]}
    with pytest.raises(ValueError, match="personal"):
        plan_sync(mapping, existing)
    with pytest.raises(ValueError, match="Forbidden"):
        plan_sync({"notes": []}, {})


def test_default_cli_is_offline_dry_run(content_fixture, monkeypatch, capsys):
    import sync_to_supabase as sync
    lesson, manifest, _ = content_fixture
    monkeypatch.setattr(sync, "validate_module", lambda *_a, **_k: ([], []))
    monkeypatch.setattr(sync, "read_json", lambda _: manifest)
    monkeypatch.setattr(sync, "build_mapping", lambda *_: {"courses": manifest["courses"]})
    monkeypatch.setattr(sys, "argv", ["sync_to_supabase.py"])
    monkeypatch.setattr(sync, "urlopen", lambda *_a, **_k: pytest.fail("Dry run must not use network"))
    assert sync_main() == 0
    assert "DRY RUN: offline" in capsys.readouterr().out


@pytest.fixture
def sync_modules_fixture(content_fixture):
    base = Path(__file__).resolve().parents[2] / "data/test_runs"
    root = base / uuid.uuid4().hex
    lesson, manifest, extracted = content_fixture
    manifest["modules"].append({**manifest["modules"][0], "id": uid("module7"), "position": 7, "slug": "module7"})
    authored = [lesson]
    for position, slug in enumerate(("second", "third"), 1):
        sibling = deepcopy(lesson)
        sibling.update(id=uid(slug), module_id=uid("module7"), slug=slug, title=slug.title(), position=position)
        sibling["quiz"]["id"] = uid(slug + "quiz")
        for i, question in enumerate(sibling["quiz"]["questions"]):
            question["id"] = uid(f"{slug}q{i}")
            for j, option in enumerate(question["options"]):
                option["id"] = uid(f"{slug}q{i}o{j}")
        for i, card in enumerate(sibling["flashcards"]):
            card["id"] = uid(f"{slug}card{i}")
        authored.append(sibling)
        manifest["lessons"].append({k: deepcopy(sibling[k]) for k in manifest["lessons"][0]})
        manifest["lesson_sources"].append({"lesson_id": sibling["id"], **sibling["sources"][0]})
    manifest["lessons"].append({**manifest["lessons"][-1], "id": uid("unauthored"), "slug": "unauthored", "position": 3})
    values = [("data/processed/courses.json", manifest)]
    values.extend((f"data/extracted/{doc_id}.json", value) for doc_id, value in extracted.items())
    values.extend((f"data/processed/content/module-{1 if i == 0 else 7:02d}/{value['slug']}.json", value)
                  for i, value in enumerate(authored))
    for relative, value in values:
        path = root / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(value, ensure_ascii=False), encoding="utf-8")
    (root / "data/processed/content/module-09").mkdir()
    try:
        yield root, authored
    finally:
        if root.resolve().is_relative_to(base.resolve()):
            shutil.rmtree(root)


def test_sync_maps_and_validates_all_authored_modules_once(sync_modules_fixture, monkeypatch):
    import sync_to_supabase as sync
    root, authored = sync_modules_fixture
    validate = sync.validate_module
    calls = []
    def validate_once(*args, **kwargs):
        calls.append((args[1], kwargs["lesson_slugs"], kwargs["strict"]))
        return validate(*args, **kwargs)
    monkeypatch.setattr(sync, "validate_module", validate_once)
    monkeypatch.setattr(sync, "urlopen", lambda *_a, **_k: pytest.fail("Dry run must not use network"))
    snapshot = root / "data/snapshot.json"
    monkeypatch.setattr(sys, "argv", ["sync_to_supabase.py", "--root", str(root), "--dry-run",
                                      "--write-snapshot", str(snapshot)])
    assert sync_main() == 0
    assert calls == [(1, ["first"], None), (7, ["second", "third"], None)]
    mapping = json.loads(snapshot.read_text(encoding="utf-8"))
    assert {row["id"] for row in mapping["quizzes"]} == {lesson["quiz"]["id"] for lesson in authored}
    assert {row["id"] for row in mapping["questions"]} == {q["id"] for lesson in authored for q in lesson["quiz"]["questions"]}
    assert {row["id"] for row in mapping["flashcards"]} == {c["id"] for lesson in authored for c in lesson["flashcards"]}
    unauthored = next(row for row in mapping["lessons"] if row["id"] == uid("unauthored"))
    assert set(unauthored) == {"id", "module_id", "slug", "title", "position"}


@pytest.mark.parametrize("module_number,slug", [(1, "first"), (7, "second")])
def test_sync_refuses_invalid_content_in_any_authored_module(sync_modules_fixture, monkeypatch, module_number, slug):
    import sync_to_supabase as sync
    root, authored = sync_modules_fixture
    lesson = next(value for value in authored if value["slug"] == slug)
    lesson["quiz"]["questions"][0]["options"][0]["is_correct"] = False
    path = root / f"data/processed/content/module-{module_number:02d}/{slug}.json"
    path.write_text(json.dumps(lesson), encoding="utf-8")
    monkeypatch.setattr(sync, "build_mapping", lambda *_: pytest.fail("Invalid content must fail before mapping"))
    monkeypatch.setattr(sync, "urlopen", lambda *_a, **_k: pytest.fail("Invalid content must not use network"))
    monkeypatch.setattr(sys, "argv", ["sync_to_supabase.py", "--root", str(root), "--dry-run"])
    with pytest.raises(ValueError, match=f"Content validation failed: module-{module_number:02d}: {slug}.json"):
        sync_main()


def test_apply_requires_both_credentials_without_network(content_fixture, monkeypatch):
    import sync_to_supabase as sync
    monkeypatch.setattr(sync, "validate_module", lambda *_a, **_k: ([], []))
    monkeypatch.setattr(sync, "read_json", lambda _: content_fixture[1])
    monkeypatch.setattr(sync, "build_mapping", lambda *_: {})
    monkeypatch.setattr(sys, "argv", ["sync_to_supabase.py", "--apply"])
    monkeypatch.delenv("SUPABASE_URL", raising=False)
    monkeypatch.delenv("SUPABASE_SERVICE_ROLE_KEY", raising=False)
    monkeypatch.setattr(sync, "urlopen", lambda *_a, **_k: pytest.fail("Must fail before network"))
    with pytest.raises(ValueError, match="requires"):
        sync_main()


def test_rest_apply_only_planned_content_rows(content_fixture, monkeypatch):
    lesson, manifest, _ = content_fixture
    mapping = build_mapping(manifest, [lesson])
    plan = plan_sync(mapping, {})
    client = SupabaseRest("https://project.invalid", "placeholder")
    calls = []
    def request(table, query, method, rows, headers):
        calls.append((table, query, method, rows))
        return [rows] if method == "PATCH" else None
    monkeypatch.setattr(client, "request", request)
    client.apply(plan)
    assert {c[0] for c in calls} <= set(COLUMNS)
    assert all(c[2] in ("POST", "PATCH") and c[3] for c in calls)
    assert all(c[1].get("owner_id") == "is.null" for c in calls if c[2] == "PATCH")
    assert not any("storage" in c[0] for c in calls)


def test_personal_card_created_during_sync_is_not_overwritten(content_fixture, monkeypatch):
    lesson, manifest, _ = content_fixture
    row = build_mapping(manifest, [lesson])["flashcards"][0]
    client = SupabaseRest("https://project.invalid", "placeholder")
    calls = []
    def request(table, query, method, rows, headers):
        calls.append((method, query, headers))
        return [] if method == "PATCH" else None
    monkeypatch.setattr(client, "request", request)
    with pytest.raises(RuntimeError, match="ownership"):
        client.apply({"flashcards": {"rows": [row]}})
    assert calls[0][2]["Prefer"].startswith("resolution=ignore-duplicates")
    assert calls[1][1]["owner_id"] == "is.null"


def test_remote_snapshot_reads_shared_cards_only(monkeypatch):
    client = SupabaseRest("https://project.invalid", "placeholder")
    calls = []
    def request(table, query):
        calls.append((table, query))
        return []
    monkeypatch.setattr(client, "request", request)
    assert set(client.existing()) == set(COLUMNS)
    card_queries = [query for table, query in calls if table == "flashcards"]
    assert len(card_queries) == 1
    assert card_queries[0]["owner_id"] == "is.null"
