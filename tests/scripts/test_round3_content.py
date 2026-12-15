from copy import deepcopy
import hashlib
import json
from pathlib import Path
import shutil
import sys
import uuid

import pytest


sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
from author_content import author
from content_markdown import fenced_blocks, prose_text, run_python_example
from validate_content import empty_fields, select_module_lessons, validate_lesson, validate_module, words
from test_content import content_fixture, uid


TITLES = ["Vì sao cần học bài này", "Trực giác", "Giải thích chi tiết", "Ví dụ tính tay", "Thực hành với Python",
          "Lỗi thường gặp", "Ứng dụng thực tế", "Tóm tắt", "Tự kiểm tra", "Giải thích bổ sung (AI)"]
SOURCE = "> [!SOURCE]\n> Nguồn: Tài liệu, tr. 2–3"


def template():
    sections = {title: "Explain a concept.\n\n" + SOURCE for title in TITLES[:-2]}
    sections[TITLES[0]] = "@@PROSE@@\n\n" + SOURCE
    sections["Ví dụ tính tay"] = "### Ví dụ 1 — Addition\n\n$1+1=2$, then $2+1=3$.\n\n### Ví dụ 2 — Product\n\n$2*2=4$, then $4+1=5$.\n\n" + SOURCE
    sections["Thực hành với Python"] = "```python\nprint(3)\n```\n```text\n3\n```\n\n" + SOURCE
    sections["Lỗi thường gặp"] = "### First mistake\n\nExplain the first cause.\n\n### Second mistake\n\nExplain the second cause.\n\n### Third mistake\n\nExplain the third cause.\n\n" + SOURCE
    sections["Tự kiểm tra"] = "\n\n".join(f"### Question {i}?\n\n> [!TIP]\n> Đáp án\n> Explanation for question {i}." for i in range(1, 5))
    sections["Giải thích bổ sung (AI)"] = "Additional teaching advice."
    return sections


def markdown(sections=None, target_words=1600):
    sections = template() if sections is None else sections
    text = "\n\n".join(f"## {title}\n\n{body}" for title, body in sections.items())
    count = len(words(prose_text(text.replace("@@PROSE@@", ""))))
    return text.replace("@@PROSE@@", " ".join(f"teaching{i}" for i in range(target_words - count)))


def resize_questions(lesson, count):
    original = deepcopy(lesson["quiz"]["questions"][0])
    questions = []
    for i in range(count):
        question = deepcopy(original)
        question.update(id=uid(f"round3q{i}"), scenario=i < 2)
        for j, option in enumerate(question["options"]):
            option["id"] = uid(f"round3q{i}o{j}")
        questions.append(question)
    lesson["quiz"]["questions"] = questions


@pytest.fixture
def round3_fixture(content_fixture):
    lesson, manifest, extracted = content_fixture
    lesson.update(content_version=3, omitted_sections=[], content_md=markdown())
    resize_questions(lesson, 10)
    first = deepcopy(lesson["flashcards"][0])
    lesson["flashcards"] = [{**deepcopy(first), "id": uid(f"round3c{i}")} for i in range(10)]
    return lesson, manifest, extracted


def failures(fixture, execute=False):
    return validate_lesson(*fixture, strict=True, execute=execute)[0]


def test_round3_valid_document_and_metrics(round3_fixture):
    errors, report = validate_lesson(*round3_fixture, strict=True, execute=False)
    assert errors == []
    assert report["words"] == 1600
    assert report["worked_examples"] == 2
    assert report["python_examples"] == 1
    assert report["self_checks"] == 4
    assert report["scenario_questions"] == 2


@pytest.mark.parametrize("change", ["swap", "typo", "duplicate", "missing"])
def test_exact_h2_section_order_and_titles(round3_fixture, change):
    sections = template()
    items = list(sections.items())
    if change == "swap":
        items[1], items[2] = items[2], items[1]
    elif change == "typo":
        items[1] = ("Truc giac", items[1][1])
    elif change == "missing":
        items.pop(6)
    text = markdown(dict(items))
    if change == "duplicate":
        text += "\n\n## Tóm tắt\n\nExtra paragraph.\n\n" + SOURCE
    round3_fixture[0]["content_md"] = text
    assert any("H2 section titles/order" in error for error in failures(round3_fixture))


def test_omission_requires_reason_and_citation(round3_fixture):
    lesson = round3_fixture[0]
    sections = template()
    sections.pop("Ứng dụng thực tế")
    lesson["content_md"] = markdown(sections)
    lesson["omitted_sections"] = [{"title": "Ứng dụng thực tế", "reason": "The cited source offers no application material.",
                                   "source": deepcopy(lesson["sources"][0])}]
    assert failures(round3_fixture) == []
    lesson["omitted_sections"][0]["reason"] = ""
    assert failures(round3_fixture)


@pytest.mark.parametrize("kind", ["IMPORTANT", "CAUTION", "source", "ARBITRARY"])
def test_unknown_callout_kinds_fail(round3_fixture, kind):
    lesson = round3_fixture[0]
    lesson["content_md"] = lesson["content_md"].replace("Explain a concept.", f"> [!{kind}]\n> Extra material.", 1)
    assert any("Unknown callout kind" in error for error in failures(round3_fixture))


def test_all_five_callouts_and_code_fence_literals(round3_fixture):
    lesson = round3_fixture[0]
    lesson["content_md"] = lesson["content_md"].replace("Explain a concept.", "> [!NOTE]\n> A note.\n\n> [!WARNING]\n> A warning.\n\n> [!EXAMPLE]\n> An example.", 1)
    lesson["content_md"] = lesson["content_md"].replace("print(3)\n```\n```text\n3", 'print("> [!IMPORTANT]")\n```\n```text\n> [!IMPORTANT]')
    assert failures(round3_fixture) == []


@pytest.mark.parametrize("replacement", ["tr. 1–3", "tr. 2–4", "tr. 3–2", "tr. 2-3", "Unknown title, tr. 2–3"])
def test_source_callout_page_bounds_and_format(round3_fixture, replacement):
    lesson = round3_fixture[0]
    if replacement.startswith("Unknown"):
        lesson["content_md"] = lesson["content_md"].replace("Tài liệu, tr. 2–3", replacement, 1)
    else:
        lesson["content_md"] = lesson["content_md"].replace("tr. 2–3", replacement, 1)
    assert any("SOURCE" in error for error in failures(round3_fixture))


def test_source_must_be_last_and_single_line(round3_fixture):
    lesson = round3_fixture[0]
    lesson["content_md"] = lesson["content_md"].replace(SOURCE, SOURCE + "\n> Another citation line.", 1)
    assert any("one citation line" in error for error in failures(round3_fixture))
    lesson["content_md"] = markdown().replace(SOURCE, SOURCE + "\n\nContent after source.", 1)
    assert any("end with a SOURCE" in error for error in failures(round3_fixture))


@pytest.mark.parametrize("count,valid", [(1499, False), (1500, True), (3500, True), (3501, False)])
def test_prose_length_boundaries(round3_fixture, count, valid):
    round3_fixture[0]["content_md"] = markdown(target_words=count)
    errors = failures(round3_fixture)
    assert (not errors) is valid
    if not valid:
        assert any("Prose length" in error for error in errors)


@pytest.mark.parametrize("count,valid", [(1999, False), (2000, True)])
def test_length_minimum_depends_on_cited_pages(round3_fixture, count, valid):
    lesson, manifest, extracted = round3_fixture
    lesson["sources"][0]["page_end"] = 9
    manifest["lesson_sources"][0]["page_end"] = 9
    manifest["documents"][0]["page_count"] = 9
    extracted[uid("document")]["chunks"].extend({"page_number": page, "text": f"Source page {page}."} for page in range(4, 10))
    lesson["content_md"] = markdown(target_words=count)
    errors = failures(round3_fixture)
    assert (not errors) is valid
    if not valid:
        assert any("2000–3500" in error for error in errors)


@pytest.mark.parametrize("cited_pages,minimum", [(4, 1500), (12, 3000), (14, 3000), (20, 3000)])
def test_length_minimum_is_capped(round3_fixture, cited_pages, minimum):
    lesson, manifest, extracted = round3_fixture
    page_end = cited_pages + 1
    lesson["sources"][0]["page_end"] = page_end
    manifest["lesson_sources"][0]["page_end"] = page_end
    manifest["documents"][0]["page_count"] = page_end
    extracted[uid("document")]["chunks"].extend(
        {"page_number": page, "text": f"Source page {page}."} for page in range(4, page_end + 1)
    )
    for count, valid in [(minimum - 1, False), (minimum, True), (3500, True), (3501, False)]:
        lesson["content_md"] = markdown(target_words=count)
        errors, report = validate_lesson(*round3_fixture, strict=True, execute=False)
        assert report["minimum_words"] == minimum
        assert (not errors) is valid
        if not valid:
            assert errors == [f"Prose length {count} outside {minimum}–3500 words"]


def test_prose_excludes_code_output_math_and_source_metadata():
    text = "## A title\n\nActual prose. $x + y = z$\n\n$$\na + b = c\n$$\n\n```python\nprint('fake words')\n```\n```text\nfake words\n```\n\nInline `code tokens` excluded.\n\n> [!SOURCE]\n> Nguồn: Tài liệu, tr. 2–3\n"
    assert words(prose_text(text)) == ["actual", "prose", "inline", "excluded"]


def test_code_and_math_cannot_pad_minimum_length(round3_fixture):
    lesson = round3_fixture[0]
    lesson["content_md"] = markdown(target_words=1499) + "\n\n$$\n" + "x " * 1000 + "\n$$\n"
    assert any("Prose length 1499" in error for error in failures(round3_fixture))


def test_worked_examples_need_numeric_arithmetic(round3_fixture):
    lesson = round3_fixture[0]
    lesson["content_md"] = lesson["content_md"].replace("$2*2=4$, then $4+1=5$.", "No calculation is provided.")
    assert any("2 worked numeric" in error for error in failures(round3_fixture))


def test_mistakes_and_self_checks_have_minimum_counts(round3_fixture):
    lesson = round3_fixture[0]
    lesson["content_md"] = lesson["content_md"].replace("### Third mistake", "Third mistake").replace("### Question 4?", "Question 4?")
    errors = failures(round3_fixture)
    assert any("3 items" in error for error in errors)
    assert any("4 items" in error for error in errors)


def test_self_check_answer_structure_and_details_rejection(round3_fixture):
    lesson = round3_fixture[0]
    lesson["content_md"] = lesson["content_md"].replace("> Đáp án", "> Answer", 1)
    assert any("TIP callout headed Đáp án" in error for error in failures(round3_fixture))
    lesson["content_md"] = markdown() + "\n<details>hidden</details>"
    assert any("details" in error for error in failures(round3_fixture))


@pytest.mark.parametrize("change", ["missing", "intervening_prose", "wrong_tag", "missing_output"])
def test_python_requires_immediately_following_text_block(round3_fixture, change):
    lesson = round3_fixture[0]
    text = lesson["content_md"]
    if change == "missing":
        text = text.replace("```python\nprint(3)\n```\n```text\n3\n```", "")
    elif change == "intervening_prose":
        text = text.replace("```\n```text", "```\nUnexpected prose.\n```text")
    elif change == "wrong_tag":
        text = text.replace("```text", "```plaintext")
    else:
        text = text.replace("```text\n3\n```", "")
    lesson["content_md"] = text
    assert any("Python" in error or "python" in error for error in failures(round3_fixture))


@pytest.mark.parametrize("language", ["py", "bash", "dockerfile", "yaml", "json", "toml", "javascript", "Python", "python3", ""])
def test_illustrative_fences_need_no_output_and_are_not_executed(round3_fixture, workspace, language):
    lesson, manifest, extracted = round3_fixture
    lesson["content_md"] = lesson["content_md"].replace(
        "print(3)\n```\n```text\n3\n```",
        f"print(3)\n```\n```text\n3\n```\n\n```{language}\nraise RuntimeError('illustrative only')\n```",
    )
    errors, report = validate_lesson(lesson, manifest, extracted, strict=True, scratch_root=workspace)
    assert errors == []
    assert report["python_examples"] == 1


@pytest.mark.parametrize("omit_practice", [False, True])
def test_lessons_require_executed_python_even_with_illustrations(round3_fixture, omit_practice):
    lesson = round3_fixture[0]
    sections = template()
    if omit_practice:
        sections.pop("Thực hành với Python")
        lesson["omitted_sections"] = [{"title": "Thực hành với Python", "reason": "The source only describes deployment configuration.",
                                       "source": deepcopy(lesson["sources"][0])}]
    else:
        sections["Thực hành với Python"] = "```py\nprint(3)\n```\n\n" + SOURCE
    lesson["content_md"] = markdown(sections)
    assert "At least one Python example is required" in failures(round3_fixture)


@pytest.mark.parametrize("count,valid", [(7, False), (8, True), (12, True), (13, False)])
def test_quiz_question_count(round3_fixture, count, valid):
    resize_questions(round3_fixture[0], count)
    assert (not failures(round3_fixture)) is valid


def test_scenario_question_count_and_boolean_type(round3_fixture):
    lesson = round3_fixture[0]
    lesson["quiz"]["questions"][1]["scenario"] = False
    assert any("2 scenario" in error for error in failures(round3_fixture))
    lesson["quiz"]["questions"][1]["scenario"] = 1
    assert any("boolean" in error for error in failures(round3_fixture))


@pytest.mark.parametrize("count,valid", [(7, False), (8, True), (15, True), (16, False)])
def test_flashcard_count(round3_fixture, count, valid):
    lesson = round3_fixture[0]
    original = lesson["flashcards"][0]
    lesson["flashcards"] = [{**deepcopy(original), "id": uid(f"countcard{i}")} for i in range(count)]
    assert (not failures(round3_fixture)) is valid


@pytest.fixture
def workspace():
    base = Path(__file__).resolve().parents[2] / "data/test_runs"
    path = base / uuid.uuid4().hex
    path.mkdir(parents=True)
    try:
        yield path
    finally:
        if path.resolve().is_relative_to(base.resolve()):
            shutil.rmtree(path)


@pytest.mark.parametrize("code,expected", [("print(2 + 3)", "5\n"), ('print(" leading  ")', " leading\n")])
def test_example_execution_passes_and_normalizes_trailing_whitespace(workspace, code, expected):
    assert run_python_example(code, expected, scratch_root=workspace) is None


def test_example_wrong_stdout_fails(workspace):
    assert "stdout mismatch" in run_python_example("print(5)", "4\n", scratch_root=workspace)


def test_example_exception_fails(workspace):
    failure = run_python_example("raise ValueError('deliberate')", "", scratch_root=workspace)
    assert "ValueError: deliberate" in failure


def test_example_timeout_fails(workspace):
    assert "timed out" in run_python_example("while True:\n    pass", "", timeout=0.2, scratch_root=workspace)


def test_examples_get_fresh_directories_and_processes(workspace):
    first = "from pathlib import Path\nPath('marker').write_text('value')\nprint(Path('marker').is_file())"
    second = "from pathlib import Path\nprint(Path('marker').exists())"
    assert run_python_example(first, "True\n", scratch_root=workspace) is None
    assert run_python_example(second, "False\n", scratch_root=workspace) is None
    assert list(workspace.iterdir()) == []


def test_examples_deny_network_and_external_file_writes(workspace):
    failure = run_python_example("import socket\nsocket.socket()", "", scratch_root=workspace)
    assert "disabled" in failure
    target = workspace / "outside.txt"
    code = f"from pathlib import Path\nPath({str(target)!r}).write_text('not allowed')"
    assert "temporary directory" in run_python_example(code, "", scratch_root=workspace)
    assert not target.exists()


def test_examples_deny_non_runtime_file_reads(workspace):
    target = workspace / "private.txt"
    target.write_text("not for the example", encoding="utf-8")
    failure = run_python_example(f"from pathlib import Path\nprint(Path({str(target)!r}).read_text())", "", scratch_root=workspace)
    assert "reads are limited" in failure


def test_examples_do_not_inherit_secrets_and_use_agg(workspace, monkeypatch):
    monkeypatch.setenv("EXAMPLE_PRIVATE_SETTING", "placeholder")
    code = "import os\nimport matplotlib\nprint('EXAMPLE_PRIVATE_SETTING' in os.environ)\nprint(matplotlib.get_backend().lower())"
    assert run_python_example(code, "False\nagg\n", scratch_root=workspace) is None


def test_examples_reject_unsupported_direct_imports(workspace):
    assert "unsupported library" in run_python_example("import requests", "", scratch_root=workspace)


LIBRARY_EXAMPLES = {
    "torch": ("import torch\ntorch.manual_seed(0)\nprint((torch.randint(0, 10, (3,)) * 2).tolist())\nprint(torch.version.cuda)", "[8, 18, 6]\nNone\n"),
    "fastapi": ('''from fastapi import FastAPI
from fastapi.testclient import TestClient
app = FastAPI()
@app.get("/answer")
def answer():
    return {"answer": 42}
with TestClient(app) as client:
    response = client.get("/answer")
    print(response.status_code, response.json()["answer"])
''', "200 42\n"),
    "pydantic": ('''from pydantic import BaseModel, Field, ValidationError
class Item(BaseModel):
    quantity: int = Field(gt=0)
print(Item.model_validate({"quantity": "3"}).quantity)
try:
    Item(quantity=-1)
except ValidationError as exc:
    print(exc.errors()[0]["type"])
''', "3\ngreater_than\n"),
    "langchain_core": ('''from langchain_core.language_models.fake import FakeListLLM
from langchain_core.output_parsers import StrOutputParser
from langchain_core.prompts import PromptTemplate
chain = PromptTemplate.from_template("Say {word}") | FakeListLLM(responses=["offline answer"]) | StrOutputParser()
print(chain.invoke({"word": "hello"}))
''', "offline answer\n"),
}


def test_torch_example(workspace):
    assert run_python_example(*LIBRARY_EXAMPLES["torch"], scratch_root=workspace) is None


def test_fastapi_testclient_example(workspace):
    assert run_python_example(*LIBRARY_EXAMPLES["fastapi"], scratch_root=workspace) is None


@pytest.mark.parametrize("code", [
    "import socket\nsocket.socket()",
    "import socket\nsocket.socketpair()",
    "import asyncio\nimport socket\nasync def outbound():\n    socket.socket()\nasyncio.run(outbound())",
    "import httpx\nhttpx.get('http://127.0.0.1:9', trust_env=False)",
    "import subprocess\nimport sys\nsubprocess.run([sys.executable, '-c', 'print(1)'])",
])
def test_testclient_does_not_enable_network_or_child_processes(workspace, code):
    example = LIBRARY_EXAMPLES["fastapi"][0] + "\n" + code
    assert "Network and child processes are disabled" in run_python_example(example, "", scratch_root=workspace)


def test_testclient_does_not_enable_external_writes(workspace):
    target = workspace / "outside.txt"
    example = LIBRARY_EXAMPLES["fastapi"][0] + f"\nfrom pathlib import Path\nPath({str(target)!r}).write_text('blocked')"
    assert "temporary directory" in run_python_example(example, "", scratch_root=workspace)
    assert not target.exists()


def test_pydantic_example(workspace):
    assert run_python_example(*LIBRARY_EXAMPLES["pydantic"], scratch_root=workspace) is None


def test_langchain_core_fake_chain_example(workspace):
    assert run_python_example(*LIBRARY_EXAMPLES["langchain_core"], scratch_root=workspace) is None


def test_markdown_validation_actually_executes_python(round3_fixture, workspace):
    lesson, manifest, extracted = round3_fixture
    lesson["content_md"] = lesson["content_md"].replace("print(3)", "print(7)")
    errors, _ = validate_lesson(lesson, manifest, extracted, strict=True, scratch_root=workspace)
    assert any("stdout mismatch" in error for error in errors)


def write_fixture(root, lesson, manifest, extracted):
    for relative, value in [("data/processed/courses.json", manifest), (f"data/extracted/{uid('document')}.json", extracted[uid("document")])]:
        path = root / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(value, ensure_ascii=False), encoding="utf-8")


def test_any_module_and_subset_validation(round3_fixture, workspace):
    lesson, manifest, extracted = round3_fixture
    manifest["modules"][0]["position"] = 7
    write_fixture(workspace, lesson, manifest, extracted)
    folder = workspace / "data/processed/content/module-07"
    folder.mkdir(parents=True)
    (folder / "first.json").write_text(json.dumps(lesson, ensure_ascii=False), encoding="utf-8")
    manifest["lessons"].append({**manifest["lessons"][0], "id": uid("not-authored"), "slug": "not-authored", "position": 2})
    (workspace / "data/processed/courses.json").write_text(json.dumps(manifest), encoding="utf-8")
    errors, reports = validate_module(workspace, 7, "first")
    assert errors == [] and len(reports) == 1
    with pytest.raises(ValueError, match="distinct slugs"):
        select_module_lessons(manifest, 7, "first,first")
    with pytest.raises(ValueError, match="distinct slugs"):
        validate_module(workspace, 7, "../first")
    assert any("Missing authored" in error for error in validate_module(workspace, 7)[0])


def test_author_subset_preserves_siblings_and_stable_ids(round3_fixture, workspace):
    lesson, manifest, extracted = round3_fixture
    manifest["modules"][0]["position"] = 7
    sibling = {**manifest["lessons"][0], "id": uid("sibling"), "slug": "sibling", "position": 2}
    manifest["lessons"].append(sibling)
    write_fixture(workspace, lesson, manifest, extracted)
    folder = workspace / "data/processed/content/module-07"
    folder.mkdir(parents=True)
    sibling_path = folder / "sibling.json"
    sibling_payload = deepcopy(lesson)
    sibling_payload.update(id=sibling["id"], slug="sibling", position=2)
    resize_questions(sibling_payload, 8)
    for i, question in enumerate(sibling_payload["quiz"]["questions"]):
        question["id"] = uid(f"siblingq{i}")
        for j, option in enumerate(question["options"]):
            option["id"] = uid(f"siblingq{i}o{j}")
    sibling_payload["quiz"]["id"] = uid("siblingquiz")
    for i, card in enumerate(sibling_payload["flashcards"]):
        card["id"] = uid(f"siblingcard{i}")
    sibling_path.write_text(json.dumps(sibling_payload), encoding="utf-8")
    before = sibling_path.read_bytes()
    draft = {k: lesson[k] for k in ("position", "summary", "objectives", "prerequisites", "difficulty", "key_takeaways", "content_md", "quiz", "flashcards")}
    path = workspace / "data/authoring/module-07.json"
    path.parent.mkdir(parents=True)
    path.write_text(json.dumps([draft], ensure_ascii=False), encoding="utf-8")
    assert len(author(workspace, path, 7, "first")) == 1
    authored = folder / "first.json"
    digest = hashlib.sha256(authored.read_bytes()).hexdigest()
    author(workspace, path, 7)
    assert hashlib.sha256(authored.read_bytes()).hexdigest() == digest
    assert sibling_path.read_bytes() == before
    assert validate_module(workspace, 7, "first")[0] == []


def test_round3_does_not_pass_as_legacy_without_explicit_version(round3_fixture):
    lesson = round3_fixture[0]
    lesson.pop("content_version")
    assert any("content_version" in error for error in failures(round3_fixture))
