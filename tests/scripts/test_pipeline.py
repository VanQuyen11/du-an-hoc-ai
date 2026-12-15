import importlib.util
import io
from pathlib import Path
import shutil
import sys
from types import SimpleNamespace
import uuid

import pytest


SCRIPT = Path(__file__).resolve().parents[2] / "scripts/pipeline.py"
SPEC = importlib.util.spec_from_file_location("pipeline", SCRIPT)
pipeline = importlib.util.module_from_spec(SPEC)
sys.modules["pipeline"] = pipeline
SPEC.loader.exec_module(pipeline)


@pytest.mark.parametrize("name", ["../secret", "folder/../../secret", "/etc/passwd", "C:/secret", "C:secret", r"..\secret", r"\\server\share\secret", "folder/./file", "folder//file", ""])
def test_rejects_escaping_paths(name):
    with pytest.raises(ValueError):
        pipeline.sanitize_path(name)


@pytest.mark.parametrize("name,expected", [
    ('B?? s?ch/a<b>:c"d|e?f*.pdf', "B__ s_ch/a_b__c_d_e_f_.pdf"),
    ("CON.txt", "_CON.txt"),
    ("folder/NUL", "folder/_NUL"),
    ("folder/LPT9.pdf", "folder/_LPT9.pdf"),
    ("folder/name. ", "folder/name"),
    ("folder/file\x00.pdf", "folder/file_.pdf"),
    ("Bộ sách/Học máy.pdf", "Bộ sách/Học máy.pdf"),
])
def test_sanitizes_windows_names(name, expected):
    assert pipeline.sanitize_path(name).as_posix() == expected


def test_long_names_are_bounded_and_deterministic():
    name = "folder/" + "t" * 200 + ".pdf"
    sanitized = pipeline.sanitize_path(name)
    assert len(sanitized.name) <= 80
    assert sanitized.suffix == ".pdf"
    assert sanitized == pipeline.sanitize_path(name)


def test_containment_rejects_escape():
    root = Path(__file__).resolve().parents[2] / "data"
    with pytest.raises(ValueError):
        pipeline.contained(root, "../prompt.txt")


def test_duplicate_content_ignores_names():
    content = b"identical document bytes"
    first = pipeline.hashlib.sha256(content).hexdigest()
    second = pipeline.hashlib.sha256(content + b"different").hexdigest()
    records = [{"original_name": "B?? sach/book.pdf", "sha256": first},
               {"original_name": "Bộ sách/book.pdf", "sha256": first},
               {"original_name": "Bộ sách/other.pdf", "sha256": second}]
    groups = pipeline.duplicate_groups(records)
    assert len(groups) == 2
    assert len(groups[first]) == 2
    assert pipeline.stable_id("document:" + first) == pipeline.stable_id("document:" + first)


@pytest.mark.parametrize("entries,total,ratio", [
    ([(60, 60), (50, 50)], 100, 200),
    ([(1000, 1)], 2000, 200),
    ([(1, 0)], 2000, 200),
    ([(-1, 1)], 2000, 200),
    ([(1, -1)], 2000, 200),
])
def test_bomb_guard_rejects(entries, total, ratio):
    with pytest.raises(ValueError):
        pipeline.guard_sizes(entries, total, ratio)


def test_bomb_guard_boundary_and_empty_files():
    assert pipeline.guard_sizes([(200, 1), (0, 0)], 200, 200) == 200


def test_sha256_reads_content_without_executing(monkeypatch):
    class Source:
        def open(self, mode):
            assert mode == "rb"
            return io.BytesIO(b"do not execute this")
    assert pipeline.sha256_file(Source()) == pipeline.hashlib.sha256(b"do not execute this").hexdigest()


def test_same_sanitized_name_different_hash_is_not_duplicate():
    assert pipeline.sanitize_path("a?.pdf") == pipeline.sanitize_path("a*.pdf")
    hashes = [pipeline.hashlib.sha256(data).hexdigest() for data in (b"first", b"second")]
    groups = pipeline.duplicate_groups([{"sha256": value} for value in hashes])
    assert len(groups) == 2


@pytest.fixture
def workspace_tmp():
    parent = Path(__file__).resolve().parents[2] / "data" / "test_runs"
    path = parent / uuid.uuid4().hex
    path.mkdir(parents=True)
    try:
        yield path
    finally:
        if path.resolve().is_relative_to(parent.resolve()):
            shutil.rmtree(path)


def mock_archive(monkeypatch, root, entries, declared_sizes=None):
    (root / "input.rar").write_bytes(b"archive fixture")
    (root / "outside.pdf").write_bytes(b"external document")
    sizes = declared_sizes or [len(data) for _, data in entries]
    infos = [SimpleNamespace(filename=name, file_size=size, compress_size=max(1, size),
                             is_file=lambda: True, is_symlink=lambda: False)
             for (name, _), size in zip(entries, sizes, strict=True)]
    class Archive:
        def __enter__(self):
            return self
        def __exit__(self, *_):
            return False
        def infolist(self):
            return infos
        def needs_password(self):
            return False
        def open(self, info):
            return io.BytesIO(entries[infos.index(info)][1])
    monkeypatch.setattr(pipeline.rarfile, "RarFile", lambda _: Archive())
    monkeypatch.setattr(pipeline.rarfile, "tool_setup", lambda **_: None)
    return SimpleNamespace(archive="input.rar", pdf="outside.pdf", unrar="unused", max_total_bytes=10000, max_ratio=200, dry_run=False)


def test_extraction_deduplicates_and_reruns_without_extra_files(monkeypatch, workspace_tmp):
    entries = [("a?.pdf", b"same"), ("Bộ sách/a.pdf", b"same"), ("a*.pdf", b"different")]
    args = mock_archive(monkeypatch, workspace_tmp, entries)
    first = pipeline.extract(workspace_tmp, args, [])
    initial_paths = sorted(str(p.relative_to(workspace_tmp)) for p in (workspace_tmp / "data/raw").rglob("*") if p.is_file())
    second = pipeline.extract(workspace_tmp, args, [])
    later_paths = sorted(str(p.relative_to(workspace_tmp)) for p in (workspace_tmp / "data/raw").rglob("*") if p.is_file())
    assert first == second
    assert len(first["records"]) == 4
    assert first["unique_files"] == 3
    assert first["duplicate_occurrences"] == 1
    assert len(initial_paths) == 3
    assert initial_paths == later_paths
    assert first["records"][0]["canonical_path"] == first["records"][1]["canonical_path"]
    assert first["records"][0]["canonical_path"] != first["records"][2]["canonical_path"]


def test_extraction_rejects_stream_larger_than_header(monkeypatch, workspace_tmp):
    args = mock_archive(monkeypatch, workspace_tmp, [("payload.pdf", b"oversized")], [1])
    with pytest.raises(ValueError, match="exceeds declared size"):
        pipeline.extract(workspace_tmp, args, [])
    assert not list((workspace_tmp / "data/raw").glob("**/*.pdf"))
    assert not (workspace_tmp / "data/raw/pending.part").exists()


def test_verified_analysis_resumes_without_reparsing(monkeypatch, workspace_tmp):
    path = workspace_tmp / "data/raw/sample.docx"
    path.parent.mkdir(parents=True)
    word = pipeline.Document()
    word.add_heading("Nội dung học", level=1)
    word.add_paragraph("Học máy và các mô hình trong Python.")
    word.save(path)
    sha = pipeline.sha256_file(path)
    doc = {"id": pipeline.stable_id(sha), "sha256": sha, "title": "sample.docx", "storage_path": "raw/sample.docx",
           "sources": [{"original_name": "sample.docx"}]}
    args = SimpleNamespace(max_total_bytes=10000000, max_ratio=200, force_analysis=False)
    first = pipeline.analyze(workspace_tmp, {"documents": [doc]}, args)
    def unexpected(*_):
        raise AssertionError("Unchanged document should reuse verified extraction")
    monkeypatch.setattr(pipeline, "analyze_one", unexpected)
    second = pipeline.analyze(workspace_tmp, {"documents": [doc]}, args)
    assert first == second
    assert second[0]["status"] == "ok"


def test_publication_flags_use_only_name_or_metadata_evidence():
    assert pipeline.publication_evidence("ordinary.pdf", {}) == []
    assert "filename: bibis.ir" in pipeline.publication_evidence("book_bibis.ir.pdf", {})
    evidence = pipeline.publication_evidence("LLMs.pdf", {"title": "Build a Large Language Model (From Scratch)", "creator": "calibre"})
    assert len(evidence) == 1
    assert "ebook/calibre" in evidence[0]
