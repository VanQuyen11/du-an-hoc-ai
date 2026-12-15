import argparse
import hashlib
import json
import math
from pathlib import Path
import sys
import uuid

from content_markdown import prose_text
from validate_content import ROOT, content_ids, empty_fields, read_json, select_module_lessons, validate_lesson, words


NAMESPACE = uuid.UUID("ff37a493-6531-4885-8396-122e1b0ccca2")


def stable_id(value):
    return str(uuid.uuid5(NAMESPACE, value))


def write_json(path, value):
    text = json.dumps(value, ensure_ascii=False, indent=2) + "\n"
    if path.is_file() and path.read_text(encoding="utf-8") == text:
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_text(text, encoding="utf-8")
    temporary.replace(path)


def package_lesson(original, draft, sources):
    lesson = {k: original[k] for k in ("id", "module_id", "slug", "title", "position")}
    lesson.update({k: draft[k] for k in ("summary", "objectives", "prerequisites", "difficulty", "key_takeaways", "content_md")})
    lesson.update(content_version=3, sources=sources, omitted_sections=draft.get("omitted_sections", []))
    lesson["estimated_minutes"] = max(1, math.ceil(len(words(prose_text(lesson["content_md"]))) / 180))
    quiz_id = stable_id(f"quiz:{lesson['id']}:practice")
    quiz = {"id": quiz_id, "title": draft["quiz"].get("title", "Tự kiểm tra: " + lesson["title"]), "kind": "practice", "questions": []}
    for position, question in enumerate(draft["quiz"]["questions"], 1):
        question_id = stable_id(f"question:{quiz_id}:{position}")
        row = {k: question[k] for k in ("type", "prompt", "explanation", "source")}
        row.update(id=question_id, difficulty=question.get("difficulty", lesson["difficulty"]), scenario=question.get("scenario", False))
        row["options"] = [{"id": stable_id(f"option:{question_id}:{index}"), "label": option["label"], "is_correct": option["is_correct"]}
                          for index, option in enumerate(question["options"], 1)]
        quiz["questions"].append(row)
    lesson["quiz"] = quiz
    lesson["flashcards"] = [{"id": stable_id(f"flashcard:{lesson['id']}:{position}"), **{k: card[k] for k in ("front", "back", "source")}}
                            for position, card in enumerate(draft["flashcards"], 1)]
    lesson["empty_fields"] = empty_fields(lesson)
    return lesson


def update_coverage(root, manifest, reports):
    index_path = root / "data/processed/content/round3-validation-index.json"
    index = read_json(index_path) if index_path.exists() else {}
    for lesson, report in reports:
        index[lesson["id"]] = {**report, "content_sha256": hashlib.sha256(lesson["content_md"].encode()).hexdigest()}
    write_json(index_path, index)
    lines = ["# Độ bao phủ nội dung — vòng 3", "",
             "Bản thảo và bài học chỉ lưu dưới data/ bị Git bỏ qua; không upload tài liệu hoặc commit nội dung sinh. scripts/author_content.py đóng gói bản thảo đã biên tập, đọc lại trang nguồn, giữ UUID ổn định và chỉ ghi các bài được chọn.", "",
             "CLI: --module N chọn module theo position trong courses.json; --lessons slug,slug chọn tập con. Không truyền --lessons khi author thì chỉ đóng gói các position có trong bản thảo. Validator CLI áp dụng vòng 3 cho mọi bài được chọn; validate_pilot được giữ làm adapter tương thích cho sync, nhận diện vòng 2/vòng 3 theo content_version, không thay hành vi dry-run.", "",
             "Đếm từ bằng token Unicode trong phần văn xuôi, bỏ toàn bộ code/output, inline code, công thức inline/display, tiêu đề và callout SOURCE. Ngưỡng mỗi bài là min(max(1500, 250 × số trang được dẫn duy nhất), 3000), tối đa 3500. Thời gian đọc = max(1, ceil(từ văn xuôi / 180)) phút, chưa gồm thời gian tự làm bài hoặc chạy code.", "",
             "Ví dụ số được phân biệt rõ với số liệu quan sát; citation xác nhận khái niệm/công thức và các ví dụ của nguồn, không biến số minh họa thành dữ liệu kinh doanh thật. Kiến thức mở rộng không có trong trang nguồn đặt dưới Giải thích bổ sung (AI). Không sao chép đoạn nguồn; kiểm tra chuỗi trùng gồm cả nội dung, quiz và thẻ, ngưỡng 40 từ liên tiếp.", "",
             "Bộ đếm ví dụ tính tay yêu cầu H3 Ví dụ N có số, ít nhất hai dấu bằng và phép tính; kiểm tra cấu trúc không thay thế rà soát đúng sai phép tính. Mỗi bài phải có ít nhất một ví dụ thực thi mang nhãn fence chính xác `python`, kể cả khi bỏ mục Thực hành với Python. Mỗi block `python` được chạy độc lập dưới 10 giây bằng interpreter của validator, cwd tạm mới, Agg, stdout đối chiếu block `text` ngay sau đó, chỉ được có khoảng trắng giữa hai block. Fence có nhãn khác `python`, như `py`, `bash`, `dockerfile`, `yaml`, `json`, `toml`, hoặc không có nhãn, chỉ minh họa: không thực thi, không cần output `text`, không được tính vào số ví dụ Python bắt buộc. Code cần mô hình tải về, API key, mạng hoặc môi trường triển khai dùng fence minh họa.", "",
             "Guard Python chặn mạng/tiến trình con và ghi ra ngoài cwd, cho phép đọc và nạp thư viện native trong runtime/virtualenv; cặp socket đánh thức nội bộ do asyncio tạo được phép để TestClient hoạt động, không mở quyền socket cho ví dụ. Đây là ràng buộc cho ví dụ được biên tập tin cậy, không phải sandbox OS để chạy mã thù địch. Import trực tiếp được phép: thư viện chuẩn, `numpy`, `pandas`, `sklearn` (scikit-learn), `matplotlib`, `torch` (CPU, wheel từ https://download.pytorch.org/whl/cpu), `fastapi`, `httpx`, `pydantic`, `langchain_core` (langchain-core); phiên bản được ghim trong requirements.txt. Phụ thuộc bắc cầu do thư viện nạp vẫn cần cho runtime; ví dụ LangChain ngoại tuyến dùng FakeListLLM, không cần tải mô hình hoặc API key.", "",
             "Chỉ được bỏ mục khi có omitted_sections nêu đúng tiêu đề, lý do nguồn không hỗ trợ và citation. Validator kiểm tra bằng chứng vị trí/lý do có mặt; người biên tập vẫn chịu trách nhiệm phán đoán nội dung nguồn. Ba mẫu mới không bỏ mục nào. Bài vòng 2 giữ nguyên và chưa đạt chuẩn chiều sâu vòng 3.", "",
             "| Module | Bài | Phiên bản | Từ văn xuôi | Ví dụ tính tay | Python | Quiz | Tình huống | Thẻ | Chuỗi trùng | Trường trống | Trạng thái |",
             "| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- |"]
    modules = {m["id"]: m for m in manifest["modules"]}
    for original in sorted(manifest["lessons"], key=lambda l: (modules[l["module_id"]]["position"], l["position"])):
        number = modules[original["module_id"]]["position"]
        path = root / "data/processed/content" / f"module-{number:02d}" / (original["slug"] + ".json")
        if not path.exists():
            continue
        lesson = read_json(path)
        report = index.get(lesson["id"], {})
        current = report.get("content_sha256") == hashlib.sha256(lesson["content_md"].encode()).hexdigest()
        version = lesson.get("content_version", 2)
        counts = [str(report.get(k, "—")) if current else "—" for k in ("worked_examples", "python_examples", "longest_copy")]
        status = "Đã kiểm tra vòng 3" if version == 3 and current else "Chờ biên tập vòng 3"
        lines.append(f"| {number} | {lesson['slug']} | {version} | {len(words(prose_text(lesson['content_md'])))} | {counts[0]} | {counts[1]} | {len(lesson['quiz']['questions'])} | {sum(q.get('scenario', False) for q in lesson['quiz']['questions'])} | {len(lesson['flashcards'])} | {counts[2]} | {', '.join(lesson['empty_fields']) or 'Không'} | {status} |")
    (root / "docs").mkdir(exist_ok=True)
    (root / "docs/CONTENT_COVERAGE.md").write_text("\n".join(lines) + "\n", encoding="utf-8")


def author(root, draft_path, module_number=1, lesson_slugs=None):
    root, draft_path = Path(root).resolve(), Path(draft_path).resolve()
    if not draft_path.is_relative_to(root / "data"):
        raise ValueError("Authored teaching drafts must remain under data/")
    manifest = read_json(root / "data/processed/courses.json")
    drafts = read_json(draft_path)
    _, module_lessons = select_module_lessons(manifest, module_number)
    indexed = {draft["position"]: draft for draft in drafts}
    if len(indexed) != len(drafts) or set(indexed) - {l["position"] for l in module_lessons}:
        raise ValueError("Draft positions must be unique and belong to the selected module")
    if lesson_slugs is None:
        lesson_slugs = [l["slug"] for l in module_lessons if l["position"] in indexed]
    _, selected = select_module_lessons(manifest, module_number, lesson_slugs)
    extracted, prepared, provenance, identifiers = {}, [], [], set()
    selected_ids = {l["id"] for l in selected}
    for existing in (root / "data/processed/content").glob("module-*/*.json"):
        lesson = read_json(existing)
        if lesson["id"] not in selected_ids:
            identifiers.update(content_ids(lesson))
    for original in selected:
        if original["position"] not in indexed:
            raise ValueError(f"Missing reviewed draft for {original['slug']}")
        draft = indexed[original["position"]]
        sources = [{k: s[k] for k in ("document_id", "page_start", "page_end")}
                   for s in manifest["lesson_sources"] if s["lesson_id"] == original["id"]]
        fingerprints = []
        for source in sources:
            doc_id = source["document_id"]
            if doc_id not in extracted:
                extracted[doc_id] = read_json(root / "data/extracted" / (doc_id + ".json"))
            pages = {c["page_number"]: c["text"] for c in extracted[doc_id]["chunks"]}
            text = "\n".join(pages.get(p, "") for p in range(source["page_start"], source["page_end"] + 1))
            fingerprints.append({**source, "source_text_sha256": hashlib.sha256(text.encode()).hexdigest()})
        lesson = package_lesson(original, draft, sources)
        failures, report = validate_lesson(lesson, manifest, extracted, strict=True, scratch_root=root / "data/lesson-example-runs")
        if failures:
            raise ValueError(lesson["slug"] + ": " + "\n".join(failures))
        if identifiers.intersection(content_ids(lesson)):
            raise ValueError("Content IDs collide with another lesson")
        identifiers.update(content_ids(lesson))
        prepared.append((lesson, report))
        provenance.append({"lesson_id": lesson["id"], "sources": fingerprints, "content_version": 3,
                           "draft_sha256": hashlib.sha256(json.dumps(draft, ensure_ascii=False, sort_keys=True).encode()).hexdigest()})
    folder = root / "data/processed/content" / f"module-{module_number:02d}"
    for lesson, _ in prepared:
        write_json(folder / (lesson["slug"] + ".json"), lesson)
    provenance_path = folder.parent / f"module-{module_number:02d}-provenance.json"
    old = read_json(provenance_path) if provenance_path.exists() else []
    merged = {entry["lesson_id"]: entry for entry in old}
    merged.update({entry["lesson_id"]: entry for entry in provenance})
    write_json(provenance_path, list(merged.values()))
    update_coverage(root, manifest, prepared)
    return [report for _, report in prepared]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", type=Path, default=ROOT)
    parser.add_argument("--draft", type=Path)
    parser.add_argument("--module", type=int, default=1)
    parser.add_argument("--lessons")
    args = parser.parse_args()
    draft = args.draft
    if draft is None:
        draft = args.root / f"data/authoring/module-{args.module:02d}-round3.json"
        if not draft.exists():
            draft = args.root / f"data/authoring/module-{args.module:02d}.json"
    reports = author(args.root, draft, args.module, args.lessons)
    print(f"Authored and validated {len(reports)} lessons in module {args.module:02d}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
