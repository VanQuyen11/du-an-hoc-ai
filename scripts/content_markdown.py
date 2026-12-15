import ast
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import time
import uuid


SECTION_TITLES = (
    "Vì sao cần học bài này", "Trực giác", "Giải thích chi tiết", "Ví dụ tính tay",
    "Thực hành với Python", "Lỗi thường gặp", "Ứng dụng thực tế", "Tóm tắt",
    "Tự kiểm tra", "Giải thích bổ sung (AI)",
)
CALLOUT_KINDS = {"NOTE", "TIP", "WARNING", "EXAMPLE", "SOURCE"}


def fenced_blocks(text):
    lines = text.splitlines(keepends=True)
    offsets, total = [], 0
    for line in lines:
        offsets.append(total)
        total += len(line)
    blocks, errors, index = [], [], 0
    while index < len(lines):
        opening = re.match(r"^ {0,3}(`{3,}|~{3,})([^\r\n]*)\r?\n?$", lines[index])
        if not opening:
            index += 1
            continue
        fence, language = opening.groups()
        end = index + 1
        closing = re.compile(r"^ {0,3}" + re.escape(fence[0]) + "{" + str(len(fence)) + r",}\s*$")
        while end < len(lines) and not closing.match(lines[end]):
            end += 1
        if end == len(lines):
            errors.append(f"Unclosed code fence at line {index + 1}")
            break
        blocks.append({"language": language.strip(), "code": "".join(lines[index + 1:end]),
                       "start": offsets[index], "end": offsets[end] + len(lines[end])})
        index = end + 1
    return blocks, errors


def outside_fences(text, blocks):
    parts, previous = [], 0
    for block in blocks:
        parts.extend((text[previous:block["start"]], re.sub(r"[^\r\n]", " ", text[block["start"]:block["end"]])))
        previous = block["end"]
    parts.append(text[previous:])
    return "".join(parts)


def prose_text(text):
    blocks, _ = fenced_blocks(text)
    text = outside_fences(text, blocks)
    text = re.sub(r"\$\$[\s\S]*?\$\$", " ", text)
    text = re.sub(r"(?<!\\)\$(?!\$)(?:\\.|[^$])*?(?<!\\)\$", " ", text)
    text = re.sub(r"(`+)(.*?)\1", " ", text, flags=re.S)
    text = re.sub(r"(?m)^\s*>\s*\[!SOURCE\]\s*\n(?:\s*>[^\n]*(?:\n|$))+", "", text)
    text = re.sub(r"(?m)^\s*#{1,6}\s+.*$", "", text)
    text = re.sub(r"(?m)^\s*>\s*\[![^\]]+\]\s*$", "", text)
    text = re.sub(r"<[^>]+>", " ", text)
    text = re.sub(r"!?\[([^\]]+)\]\([^\n)]*\)", r"\1", text)
    return text


def normalize_stdout(text):
    return "\n".join(line.rstrip() for line in text.splitlines())


def run_python_example(code, expected, timeout=10, scratch_root=None):
    if not 0 < timeout <= 10:
        raise ValueError("Example timeout must be positive and at most 10 seconds")
    try:
        tree = ast.parse(code)
    except SyntaxError as exc:
        return f"Python syntax error: {exc.msg}"
    allowed = sys.stdlib_module_names | {
        "numpy", "pandas", "sklearn", "matplotlib", "torch", "fastapi", "httpx", "pydantic", "langchain_core",
    }
    for node in ast.walk(tree):
        if isinstance(node, (ast.Import, ast.ImportFrom)):
            names = [alias.name for alias in node.names] if isinstance(node, ast.Import) else [node.module or ""]
            if any(name.split(".")[0] not in allowed for name in names):
                return "Python example imports an unsupported library"
    base = Path(scratch_root or Path(__file__).resolve().parents[1] / "data/lesson-example-runs").resolve()
    base.mkdir(parents=True, exist_ok=True)
    directory = base / uuid.uuid4().hex
    directory.mkdir()
    try:
        program = directory / "example.py"
        program.write_text(code, encoding="utf-8")
        environment = {key: os.environ[key] for key in ("SYSTEMROOT", "WINDIR", "PATH") if key in os.environ}
        environment.update(TEMP=str(directory), TMP=str(directory), MPLBACKEND="Agg", MPLCONFIGDIR=str(directory / "mpl"),
                           OPENBLAS_NUM_THREADS="1", OMP_NUM_THREADS="1", MKL_NUM_THREADS="1", NUMEXPR_NUM_THREADS="1")
        command = [sys.executable, "-I", "-B", str(Path(__file__).with_name("run_lesson_example.py")), str(program)]
        with (directory / "stdout").open("wb") as output, (directory / "stderr").open("wb") as diagnostic:
            try:
                result = subprocess.run(command, cwd=directory, env=environment, stdin=subprocess.DEVNULL,
                                        stdout=output, stderr=diagnostic, timeout=timeout, check=False)
            except subprocess.TimeoutExpired:
                return f"Python example timed out after {timeout:g} seconds"
        if (directory / "stdout").stat().st_size > 1_000_000 or (directory / "stderr").stat().st_size > 1_000_000:
            return "Python example output exceeds 1 MB"
        stdout = (directory / "stdout").read_text(encoding="utf-8")
        stderr = (directory / "stderr").read_text(encoding="utf-8")
        if result.returncode:
            return f"Python example exited {result.returncode}: {stderr.strip()[-2000:]}"
        if normalize_stdout(stdout) != normalize_stdout(expected):
            return f"Python stdout mismatch: expected {normalize_stdout(expected)!r}, got {normalize_stdout(stdout)!r}"
        return None
    except (OSError, UnicodeError) as exc:
        return f"Python example could not run: {exc}"
    finally:
        if directory.parent == base and directory.is_relative_to(base):
            for attempt in range(5):
                try:
                    shutil.rmtree(directory)
                    break
                except PermissionError as exc:
                    if getattr(exc, "winerror", None) != 32 or attempt == 4:
                        raise
                    time.sleep(0.05)


def markdown_sections(text):
    blocks, errors = fenced_blocks(text)
    visible = outside_fences(text, blocks)
    matches = list(re.finditer(r"(?m)^## ([^\r\n]+)\r?$", visible))
    sections = []
    for index, match in enumerate(matches):
        end = matches[index + 1].start() if index + 1 < len(matches) else len(visible)
        sections.append((match.group(1), visible[match.end():end]))
    return sections, blocks, errors


def validate_markdown(lesson, documents, word_counter, execute=True, scratch_root=None):
    text = lesson["content_md"]
    sections, blocks, errors = markdown_sections(text)
    titles = [title for title, _ in sections]
    omissions = lesson.get("omitted_sections", [])
    omitted = [item["title"] for item in omissions]
    if len(omitted) != len(set(omitted)):
        errors.append("Duplicate omitted section")
    for title in omitted:
        if title in titles:
            errors.append(f"Section is both present and omitted: {title}")
    required = [title for title in SECTION_TITLES[:-1] if title not in omitted]
    expected = required + ([SECTION_TITLES[-1]] if SECTION_TITLES[-1] in titles else [])
    if titles != expected:
        errors.append("H2 section titles/order must be exactly: " + " | ".join(expected))
    if re.search(r"<\s*/?\s*details\b", outside_fences(text, blocks), re.I):
        errors.append("Self-checks must not use details elements")
    visible = outside_fences(text, blocks)
    for kind in re.findall(r"(?m)^\s*>\s*\[!([^\]\n]+)\]", visible):
        if kind not in CALLOUT_KINDS:
            errors.append(f"Unknown callout kind: {kind}")
    source_pattern = re.compile(r"Nguồn: (.+), tr\. (\d+)–(\d+)")
    alerts = list(re.finditer(r"(?m)^[ \t]*>[ \t]*\[!SOURCE\][ \t]*\n(?P<body>(?:[ \t]*>[^\n]*(?:\n|$))+)", visible))
    if len(alerts) != len(re.findall(r"(?m)^\s*>\s*\[!SOURCE\]", visible)):
        errors.append("Every SOURCE callout needs a citation line")
    for alert in alerts:
        lines = [re.sub(r"^[ \t]*>[ ]?", "", line).rstrip() for line in alert["body"].splitlines()]
        citation = source_pattern.fullmatch(lines[0]) if len(lines) == 1 else None
        if not citation:
            errors.append("SOURCE callout must contain one citation line")
            continue
        title, start, end = citation.groups()
        if not any(documents.get(s["document_id"], {}).get("title") == title and
                   s["page_start"] <= int(start) <= int(end) <= s["page_end"] for s in lesson["sources"]):
            errors.append(f"SOURCE callout page bounds outside lesson: {title}, {start}–{end}")
    section_map = dict(sections)
    for title, body in sections:
        if title not in SECTION_TITLES[-2:] and not re.search(r"(?:^|\n)> \[!SOURCE\]\n> Nguồn: .+, tr\. \d+–\d+\s*\Z", body):
            errors.append(f"Section must end with a SOURCE callout: {title}")
    page_keys = {(s["document_id"], p) for s in lesson["sources"] for p in range(s["page_start"], s["page_end"] + 1)}
    count = len(word_counter(prose_text(text)))
    minimum = min(max(1500, 250 * len(page_keys)), 3000)
    if not minimum <= count <= 3500:
        errors.append(f"Prose length {count} outside {minimum}–3500 words")
    worked = 0
    hand = section_map.get("Ví dụ tính tay", "")
    chunks = re.split(r"(?m)^### ", hand)[1:]
    for chunk in chunks:
        heading, _, body = chunk.partition("\n")
        if re.match(r"Ví dụ\s+\d+\b", heading) and re.search(r"\d", body) and body.count("=") >= 2 and re.search(r"[+*/×÷]|\\(?:cdot|times|frac)", body):
            worked += 1
    if "Ví dụ tính tay" not in omitted and worked < 2:
        errors.append("Ví dụ tính tay requires at least 2 worked numeric examples")
    mistakes = section_map.get("Lỗi thường gặp", "")
    mistake_count = len(re.findall(r"(?m)^(?:###\s+|(?:\d+[.)]|[-*+])\s+)", mistakes))
    if "Lỗi thường gặp" not in omitted and mistake_count < 3:
        errors.append("Lỗi thường gặp requires at least 3 items")
    checks = re.split(r"(?m)^### ", section_map.get("Tự kiểm tra", ""))[1:]
    if "Tự kiểm tra" not in omitted and len(checks) < 4:
        errors.append("Tự kiểm tra requires at least 4 items")
    for check in checks:
        _, _, answer = check.partition("\n")
        if not re.fullmatch(r"\s*> \[!TIP\]\n> Đáp án\n(?:>[^\n]*(?:\n|$))+\s*", answer) or not re.search(r"(?m)^>\s+\S", answer.split("Đáp án", 1)[-1]):
            errors.append("Each self-check needs a TIP callout headed Đáp án followed by its answer")
    python_blocks = [b for b in blocks if b["language"] == "python"]
    if not python_blocks:
        errors.append("At least one Python example is required")
    practice_original = next((m for m in re.finditer(r"(?m)^## Thực hành với Python\r?$", visible)), None)
    if "Thực hành với Python" not in omitted and practice_original:
        next_h2 = re.search(r"(?m)^## ", visible[practice_original.end():])
        practice_end = practice_original.end() + next_h2.start() if next_h2 else len(text)
        if not any(practice_original.end() <= b["start"] < practice_end for b in python_blocks):
            errors.append("Thực hành với Python must contain a Python example")
    for index, block in enumerate(blocks):
        if block["language"] != "python":
            continue
        following = blocks[index + 1] if index + 1 < len(blocks) else None
        if not following or following["language"] != "text" or text[block["end"]:following["start"]].strip():
            errors.append("Every Python block must be immediately followed by a text block")
            continue
        if execute:
            failure = run_python_example(block["code"], following["code"], scratch_root=scratch_root)
            if failure:
                errors.append(failure)
    return errors, {"words": count, "minimum_words": minimum, "worked_examples": worked,
                    "python_examples": len(python_blocks), "self_checks": len(checks), "common_mistakes": mistake_count}
