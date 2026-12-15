import io
import json
from pathlib import Path
import shutil
import sys
from urllib.error import HTTPError
import uuid

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
from build_search_index import Embedder, SearchRest, build_index, http_json, load_lessons, split_markdown


LESSON = "a7000000-0000-4000-8000-000000000001"


def reply(value):
    return io.BytesIO(json.dumps(value).encode("utf-8"))


@pytest.fixture
def tmp_path():
    base = Path(__file__).resolve().parents[2] / "data/test_runs"
    path = base / ("search-index-" + uuid.uuid4().hex)
    path.mkdir(parents=True)
    try:
        yield path
    finally:
        if path.resolve().is_relative_to(base.resolve()):
            shutil.rmtree(path)


@pytest.fixture
def authored(tmp_path):
    folder = tmp_path / "data/processed/content/module-01"
    folder.mkdir(parents=True)
    lesson = {"id": LESSON, "content_md": "## Bài học\n\n" + "kiến thức " * 500,
              "original_document_text": "MUST NEVER BE SENT"}
    (folder / "lesson.json").write_text(json.dumps(lesson), encoding="utf-8")
    return tmp_path


def test_sections_are_authored_substrings_balanced_and_stable():
    content = "## Tiêu đề\n" + "word " * 1300 + "\n### Tiếp theo\n" + "khác " * 350
    chunks = split_markdown(content)
    assert len(chunks) == 4
    assert all(300 <= len(chunk["text"].split()) <= 600 for chunk in chunks)
    assert all(chunk["text"] in content for chunk in chunks)
    assert chunks[-1]["heading"] == "Tiếp theo"
    assert split_markdown(content) == chunks


def test_fenced_headings_not_treated_as_sections():
    chunks = split_markdown("## Real\n```python\n## fake\n```\n" + "word " * 400)
    assert len(chunks) == 1
    assert chunks[0]["heading"] == "Real"
    assert "## fake" in chunks[0]["text"]
    assert split_markdown("") == []


def test_loading_ignores_original_text_and_uses_stable_uuid5(authored):
    lessons = load_lessons(authored)
    assert lessons == load_lessons(authored)
    assert "original_document_text" not in lessons[0]
    assert all(uuid.UUID(chunk["id"]).version == 5 for chunk in lessons[0]["chunks"])


def test_default_dry_run_makes_no_http_or_cache_writes(authored):
    class Fail:
        def __getattr__(self, name):
            raise AssertionError("No HTTP or writes in dry run")
    assert build_index(authored, client=Fail(), embedder=Fail()) > 0
    assert not (authored / "data/search_index").exists()


def test_embeddings_use_correct_model_dimensions_task_and_cache(tmp_path):
    calls = []
    def opener(request, timeout):
        calls.append(request)
        assert timeout == 60
        return reply({"embedding": {"values": [0.1] * 768}})
    embedder = Embedder("test-secret", tmp_path / "cache", opener=opener, sleep=lambda _: None)
    chunk = {"heading": "Tiêu đề", "text": "Nội dung giảng dạy"}
    values = embedder.embed(chunk)
    assert len(values) == 768
    assert embedder.embed(chunk) == values
    assert len(calls) == 1
    payload = json.loads(calls[0].data)
    assert payload["model"] == "models/gemini-embedding-001"
    assert payload["taskType"] == "RETRIEVAL_DOCUMENT"
    assert payload["outputDimensionality"] == 768
    assert "test-secret" not in calls[0].full_url
    embedder.embed({**chunk, "text": "Thay đổi"})
    assert len(calls) == 2


def test_free_tier_pacing_and_cache_hits_do_not_sleep(tmp_path):
    sleeps = []
    embedder = Embedder("key", tmp_path, opener=lambda *_args, **_kwargs: reply({"embedding": {"values": [1] * 768}}),
                        sleep=sleeps.append, clock=lambda: 100)
    embedder.embed({"heading": "", "text": "first"})
    embedder.embed({"heading": "", "text": "first"})
    assert sleeps == []
    embedder.embed({"heading": "", "text": "second"})
    assert sleeps == [6.1]


@pytest.mark.parametrize("status", [429, 500, 502, 503, 504])
def test_transient_http_errors_backoff(status):
    calls, sleeps = [], []
    def opener(request, timeout):
        calls.append(request)
        if len(calls) < 3:
            raise HTTPError("https://local.invalid", status, "failure", {}, None)
        return reply({"ok": True})
    assert http_json(object(), opener, sleeps.append) == {"ok": True}
    assert sleeps == [5, 10]


def test_http_failure_is_bounded_and_does_not_expose_secret():
    def opener(*args, **kwargs):
        raise HTTPError("https://local.invalid?key=secret", 403, "secret", {}, None)
    with pytest.raises(RuntimeError, match="HTTP 403") as error:
        http_json(object(), opener, lambda _: None)
    assert "secret" not in str(error.value)


@pytest.mark.parametrize("values", [[], [1] * 767, [0] * 768, [float("nan")] * 768, [True] * 768, [1e308] * 768])
def test_bad_embeddings_never_cached(tmp_path, values):
    embedder = Embedder("key", tmp_path / "cache", opener=lambda *_args, **_kwargs: reply({"embedding": {"values": values}}))
    with pytest.raises(ValueError, match="Invalid Gemini"):
        embedder.embed({"heading": "", "text": "x"})
    assert not (tmp_path / "cache").exists()


def test_replacement_is_atomic_scoped_and_only_sends_authored_content(authored):
    calls = []
    def opener(request, timeout):
        body = json.loads(request.data)
        calls.append(body)
        assert request.full_url.endswith("/rpc/replace_lesson_chunks")
        assert body["p_lesson_id"] == LESSON
        assert "MUST NEVER BE SENT" not in request.data.decode("utf-8")
        return reply(len(body["p_chunks"]))
    class FakeEmbedder:
        def embed(self, chunk):
            return [1] * 768
    client = SearchRest("https://local.invalid", "service-key", opener=opener)
    build_index(authored, apply=True, client=client, embedder=FakeEmbedder())
    assert len(calls) == 1
    assert all("embedding" in chunk for chunk in calls[0]["p_chunks"])


def test_embedding_failure_never_replaces_lesson(authored):
    class FailEmbedder:
        def embed(self, chunk):
            raise RuntimeError("quota exhausted")
    class FailClient:
        def replace(self, *args):
            pytest.fail("A failed lesson must retain existing chunks")
    with pytest.raises(RuntimeError, match="quota"):
        build_index(authored, apply=True, client=FailClient(), embedder=FailEmbedder())


def test_empty_lessons_never_delete_existing_chunks(tmp_path):
    folder = tmp_path / "data/processed/content/module-01"
    folder.mkdir(parents=True)
    (folder / "empty.json").write_text(json.dumps({"id": LESSON, "content_md": ""}), encoding="utf-8")
    with pytest.raises(ValueError, match="No authored"):
        build_index(tmp_path)
