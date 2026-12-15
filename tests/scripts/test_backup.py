from copy import deepcopy
import json
from pathlib import Path
import shutil
import sys
from urllib.error import HTTPError, URLError
import uuid

import pytest


sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
from backup_common import (ALL_COLUMNS, ALL_KEYS, CONTENT_TABLES, PERSONAL_COLUMNS, ROOT, BackupRest,
                           credentials, data_path, json_bytes, snapshot, timestamp)
from backup_data import backup
from restore_data import apply_restore, load_backup, plan_restore, restore


@pytest.fixture
def workspace():
    base = ROOT / "data/test_runs"
    root = base / ("backup-" + uuid.uuid4().hex)
    (root / "data").mkdir(parents=True)
    try:
        yield root
    finally:
        if root.resolve().is_relative_to(base.resolve()):
            shutil.rmtree(root)


@pytest.fixture
def dataset():
    rows = {table: [] for table in ALL_COLUMNS}
    for table in CONTENT_TABLES:
        rows[table] = [{key: "1" if key != "page_start" else 1 for key in ALL_KEYS[table]}]
    rows["documents"] = [{"id": "1", "title": "Metadata", "storage_path": "raw/private.pdf",
                           "size_bytes": 123, "sha256": "a" * 64, "shareable": False}]
    rows["lessons"][0]["content_md"] = "Nội dung kiểm thử tự tạo"
    rows["question_options"][0]["is_correct"] = True
    rows["flashcards"] = [{"id": "1", "owner_id": None, "front": "Chung"},
                           {"id": "private", "owner_id": "user", "front": "Riêng"}]
    rows["profiles"] = [{"id": "user", "display_name": "Tên", "role": "student", "email": "private@example.test"}]
    rows["learning_progress"] = [{"user_id": "user", "lesson_id": "1", "status": "in_progress",
                                  "updated_at": "2026-12-14T01:00:00Z"}]
    rows["notes"] = [{"id": "note", "user_id": "user", "body_md": "Ghi chú"}]
    rows["quiz_attempts"] = [{"id": "attempt", "user_id": "user", "quiz_id": "1"}]
    rows["quiz_answers"] = [{"attempt_id": "attempt", "question_id": "1", "is_correct": True}]
    rows["flashcard_reviews"] = [{"user_id": "user", "flashcard_id": "1", "interval_days": 6}]
    return rows


class FakeRest:
    key = "test-service-secret-DO-NOT-EXPORT"

    def __init__(self, rows, cap=2):
        self.rows = deepcopy(rows)
        self.calls = []
        self.cap = cap

    def request(self, table, query, method="GET", rows=None, extra_headers=None):
        self.calls.append((table, deepcopy(query), method, deepcopy(rows), extra_headers))
        assert table in ALL_COLUMNS
        if method == "GET":
            values = self.rows.get(table, [])
            if query.get("owner_id") == "is.null":
                values = [row for row in values if row.get("owner_id") is None]
            start = query["offset"]
            return deepcopy(values[start:start + min(query["limit"], self.cap)])
        if method == "POST":
            for row in rows:
                before = next((old for old in self.rows.setdefault(table, [])
                               if all(old[k] == row[k] for k in ALL_KEYS[table])), None)
                if before is None:
                    self.rows[table].append(deepcopy(row))
                elif "ignore-duplicates" not in extra_headers["Prefer"]:
                    before.update(row)
            return None
        if method == "PATCH":
            candidates = [old for old in self.rows.get(table, [])
                          if all(str(old[k]) == query[k].removeprefix("eq.") for k in ALL_KEYS[table])]
            if table == "flashcards":
                candidates = [old for old in candidates if query["owner_id"] ==
                              ("is.null" if old.get("owner_id") is None else "eq." + old["owner_id"])]
            if table == "learning_progress":
                operator, value = query["updated_at"].split(".", 1)
                candidates = [old for old in candidates if timestamp(old["updated_at"]) < timestamp(value)
                              or operator == "lte" and timestamp(old["updated_at"]) == timestamp(value)]
                if "and" in query:
                    candidates = [old for old in candidates if query["and"] == "(updated_at.eq." + old["updated_at"] + ")"]
            for old in candidates:
                old.update(rows)
            return deepcopy(candidates)
        pytest.fail("Không được xóa dữ liệu")


def test_round_trip_default_dry_run_zero_changes_and_no_writes(workspace, dataset, capsys):
    client = FakeRest(dataset)
    folder, manifest = backup(workspace, client=client)
    plan = restore(workspace, folder, client=client)
    assert all(entry["inserts"] == entry["updates"] == 0 for entry in plan.values())
    assert "DRY RUN" in capsys.readouterr().out
    assert all(call[2] == "GET" for call in client.calls)
    assert set(manifest["tables"]) == set(CONTENT_TABLES)
    assert load_backup(workspace, folder)[0]["question_options"][0]["is_correct"] is True
    assert load_backup(workspace, folder)[0]["lessons"][0]["content_md"] == dataset["lessons"][0]["content_md"]


@pytest.mark.parametrize("personal", [False, True])
def test_personal_opt_in_profiles_without_email_and_no_secrets(workspace, dataset, monkeypatch, personal):
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", FakeRest.key)
    monkeypatch.setenv("GEMINI_API_KEY", "private-gemini-key")
    dataset["courses"][0]["unknown_key"] = FakeRest.key
    client = FakeRest(dataset)
    folder, manifest = backup(workspace, client=client, include_personal=personal)
    mapping, _ = load_backup(workspace, folder)
    assert bool(set(mapping) & set(PERSONAL_COLUMNS)) is personal
    assert len(mapping["flashcards"]) == (2 if personal else 1)
    combined = "\n".join(path.read_text(encoding="utf-8") for path in folder.iterdir())
    assert all(value not in combined for value in (FakeRest.key, "private-gemini-key", "private@example.test", "email"))
    assert manifest["include_personal"] is personal
    if personal:
        assert all(entry["inserts"] == entry["updates"] == 0 for entry in restore(workspace, folder, client=client).values())
    else:
        assert not set(PERSONAL_COLUMNS) & {call[0] for call in client.calls}


def test_secret_in_allowed_column_refused_before_creating_files(workspace, dataset, monkeypatch):
    dataset["lessons"][0]["content_md"] = FakeRest.key
    output = workspace / "data/secret-backup"
    with pytest.raises(ValueError, match="bí mật"):
        backup(workspace, output, FakeRest(dataset))
    assert not output.exists()


@pytest.mark.parametrize("name", ["lessons.json", "storage_manifest.json"])
def test_tampering_refused_before_network(workspace, dataset, name):
    folder, _ = backup(workspace, client=FakeRest(dataset))
    (folder / name).write_text("[]", encoding="utf-8")
    client = FakeRest(dataset)
    with pytest.raises(ValueError, match="Checksum"):
        restore(workspace, folder, client=client, apply=True)
    assert client.calls == []


@pytest.mark.parametrize("relative", ["outside", "data/../../escape", "data"])
def test_path_guard_before_network(workspace, dataset, relative):
    client = FakeRest(dataset)
    with pytest.raises(ValueError, match="data/"):
        backup(workspace, workspace / relative, client)
    assert client.calls == []


def test_root_cannot_redirect_to_other_workspace(workspace):
    with pytest.raises(ValueError):
        data_path(ROOT.parent / "elsewhere", ROOT.parent / "elsewhere/data/backup")


def test_pagination_handles_server_cap_below_requested_page_size(dataset):
    client = FakeRest({"courses": [{"id": str(i)} for i in range(7)]})
    assert len(snapshot(client, ["courses"])["courses"]) == 7
    assert [call[1]["offset"] for call in client.calls] == [0, 2, 4, 6, 7]


def test_offline_uses_authored_content_and_never_raw_source(workspace):
    processed = workspace / "data/processed"
    processed.mkdir()
    manifest = {table: [] for table in CONTENT_TABLES}
    manifest["lessons"] = [{"id": "1", "module_id": "m", "slug": "first", "title": "First", "position": 1,
                            "content_md": "RAW SOURCE MUST NOT LEAK"}]
    (processed / "courses.json").write_bytes(json_bytes(manifest))
    folder, report = backup(workspace, offline=True)
    mapping, _ = load_backup(workspace, folder)
    assert "content_md" not in mapping["lessons"][0]
    assert report["source"] == "offline"
    with pytest.raises(ValueError, match="cá nhân"):
        backup(workspace, offline=True, include_personal=True)


def test_progress_newer_skipped_and_timestamp_offsets_compared(dataset):
    old = deepcopy(dataset["learning_progress"][0])
    old.update(updated_at="2026-12-14T09:00:00+07:00", status="completed")
    plan = plan_restore({"learning_progress": dataset["learning_progress"]}, {"learning_progress": [old]})
    assert plan["learning_progress"]["newer_skipped"] == 1
    assert plan["learning_progress"]["changes"] == []


def test_apply_dependency_order_upserts_without_deletion(workspace, dataset):
    folder, _ = backup(workspace, client=FakeRest(dataset))
    target = FakeRest({"lessons": [{"id": "unrelated"}]})
    restore(workspace, folder, client=target, apply=True)
    writes = [call for call in target.calls if call[2] != "GET"]
    names = [call[0] for call in writes]
    assert names.index("documents") < names.index("lesson_sources")
    assert names.index("questions") < names.index("question_options")
    assert all(call[2] in ("POST", "PATCH") for call in writes)
    assert {"id": "unrelated"} in target.rows["lessons"]
    assert not any("auth" in name or name == "profiles" for name in names)
    second = restore(workspace, folder, client=target)
    assert all(entry["inserts"] == entry["updates"] == 0 for entry in second.values())


def test_progress_write_uses_atomic_timestamp_condition(dataset):
    incoming = deepcopy(dataset["learning_progress"][0])
    incoming["updated_at"] = "2026-12-15T01:00:00Z"
    client = FakeRest(dataset)
    plan = plan_restore({"learning_progress": [incoming]}, dataset)
    apply_restore(client, plan)
    assert client.calls[0][4]["Prefer"].startswith("resolution=ignore-duplicates")
    patch = client.calls[1]
    assert patch[2] == "PATCH"
    assert patch[1]["updated_at"] == "lte." + incoming["updated_at"]
    assert patch[1]["and"] == "(updated_at.eq." + dataset["learning_progress"][0]["updated_at"] + ")"


@pytest.mark.parametrize("target_empty_at_planning", [False, True])
def test_concurrent_newer_progress_is_preserved(dataset, target_empty_at_planning):
    incoming = deepcopy(dataset["learning_progress"][0])
    incoming["updated_at"] = "2026-12-15T01:00:00Z"
    plan = plan_restore({"learning_progress": [incoming]}, {} if target_empty_at_planning else dataset)
    current = {**incoming, "updated_at": "2026-12-16T01:00:00Z", "status": "completed"}
    client = FakeRest({"learning_progress": [current]})
    apply_restore(client, plan)
    assert client.rows["learning_progress"] == [current]


def test_refuses_reusing_existing_backup_directory(workspace, dataset):
    folder, _ = backup(workspace, client=FakeRest(dataset))
    before = (folder / "manifest.json").read_bytes()
    with pytest.raises(ValueError, match="tồn tại"):
        backup(workspace, folder, FakeRest(dataset))
    assert (folder / "manifest.json").read_bytes() == before


def test_shared_card_collision_and_race_never_overwrite_personal(dataset):
    shared = dataset["flashcards"][0]
    with pytest.raises(ValueError, match="chủ sở hữu"):
        plan_restore({"flashcards": [shared]}, {"flashcards": [{**shared, "owner_id": "other"}]})
    client = FakeRest({"flashcards": [{**shared, "owner_id": "other"}]})
    with pytest.raises(RuntimeError, match="Chủ sở hữu"):
        apply_restore(client, plan_restore({"flashcards": [shared]}, {}))
    assert client.rows["flashcards"][0]["owner_id"] == "other"


def test_history_restore_reports_sql_permission_gap_before_any_write(dataset):
    client = FakeRest({})
    plan = plan_restore({"courses": dataset["courses"], "quiz_attempts": dataset["quiz_attempts"]}, {})
    with pytest.raises(ValueError, match="0004"):
        apply_restore(client, plan)
    assert client.calls == []


def test_manifest_cannot_introduce_auth_tables_or_escape(workspace, dataset):
    folder, _ = backup(workspace, client=FakeRest(dataset))
    path = folder / "manifest.json"
    manifest = json.loads(path.read_text(encoding="utf-8"))
    manifest["files"]["../escape.json"] = {"sha256": "a" * 64}
    path.write_bytes(json_bytes(manifest))
    with pytest.raises(ValueError, match="tệp"):
        load_backup(workspace, folder)


def test_credentials_environment_overrides_dotenv_without_export(workspace, monkeypatch):
    (workspace / ".env").write_text('SUPABASE_URL="https://local.invalid"\nSUPABASE_SERVICE_ROLE_KEY=local-key\n', encoding="utf-8")
    monkeypatch.delenv("SUPABASE_URL", raising=False)
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "env-key")
    assert credentials(workspace) == ("https://local.invalid", "env-key")


@pytest.mark.parametrize("failure", ["http", "network"])
def test_rest_get_retries_are_limited_and_errors_hide_secrets(monkeypatch, failure):
    import backup_common
    calls = []
    def fail(*args, **kwargs):
        calls.append(1)
        if failure == "http":
            raise HTTPError("https://invalid", 503, FakeRest.key, {}, None)
        raise URLError(FakeRest.key)
    monkeypatch.setattr(backup_common, "urlopen", fail)
    monkeypatch.setattr(backup_common.time, "sleep", lambda _: None)
    client = BackupRest("https://project.invalid", FakeRest.key)
    with pytest.raises(RuntimeError) as error:
        client.request("courses", {})
    assert len(calls) == 3
    assert FakeRest.key not in str(error.value)
    calls.clear()
    with pytest.raises(RuntimeError):
        client.request("courses", {}, "POST", [])
    assert len(calls) == 1
