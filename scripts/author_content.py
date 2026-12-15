import argparse
import hashlib
import json
import math
from pathlib import Path
import sys
import uuid

from validate_content import ROOT, empty_fields, read_json, validate_pilot, words


NAMESPACE = uuid.UUID("ff37a493-6531-4885-8396-122e1b0ccca2")


def stable_id(value):
    return str(uuid.uuid5(NAMESPACE, value))


def author(root, draft_path):
    manifest = read_json(root / "data/processed/courses.json")
    drafts = read_json(draft_path)
    module = next(m for m in manifest["modules"] if m["position"] == 1)
    lessons = sorted((l for l in manifest["lessons"] if l["module_id"] == module["id"]), key=lambda l: l["position"])
    if len(lessons) != 30 or {d["position"] for d in drafts} != set(range(1, 31)) or len(drafts) != 30:
        raise ValueError("Require exactly 30 reviewed drafts")
    documents = {d["id"]: d for d in manifest["documents"]}
    drafts = {d["position"]: d for d in drafts}
    provenance = []
    for original in lessons:
        draft = drafts[original["position"]]
        sources = [{k: s[k] for k in ("document_id", "page_start", "page_end")}
                   for s in manifest["lesson_sources"] if s["lesson_id"] == original["id"]]
        if len(sources) != 1:
            raise ValueError("Pilot drafts require one document per lesson")
        source = sources[0]
        extracted = read_json(root / "data/extracted" / (source["document_id"] + ".json"))
        pages = {c["page_number"]: c["text"] for c in extracted["chunks"]}
        source_text = "\n".join(pages[p] for p in range(source["page_start"], source["page_end"] + 1))
        if len(words(source_text)) < 50 and draft["units"]:
            raise ValueError("Source too thin; leave unsupported fields empty")
        lesson = {k: original[k] for k in ("id", "module_id", "slug", "title", "position")}
        lesson.update({k: draft[k] for k in ("summary", "objectives", "difficulty")})
        lesson["prerequisites"] = [lessons[p - 1]["slug"] for p in draft["prerequisites"]]
        lesson["sources"] = sources
        lesson["key_takeaways"] = draft["key_takeaways"]
        quiz_id = stable_id(f"quiz:{lesson['id']}:practice")
        quiz = {"id": quiz_id, "title": "Tự kiểm tra: " + lesson["title"], "kind": "practice", "questions": []}
        cards, sections = [], []
        for i, unit in enumerate(draft["units"], 1):
            start, end = unit["pages"]
            citation = {"document_id": source["document_id"], "page_start": start, "page_end": end}
            if not source["page_start"] <= start <= end <= source["page_end"]:
                raise ValueError(f"Draft citation outside lesson: {lesson['slug']}")
            line = f"Nguồn: {documents[source['document_id']]['title']}, tr. {start}–{end}"
            text = unit["text"]
            if unit.get("display_formula"):
                text += f"\n\n$$\n{unit['display_formula']}\n$$"
            sections.append(f"## {unit['heading']}\n\n{text}\n\n{line}")
            question_id = stable_id(f"question:{quiz_id}:{i}")
            answers = unit["answers"]
            options = [{"label": answer, "is_correct": True} for answer in answers]
            options.extend({"label": answer, "is_correct": False} for answer in unit["distractors"])
            if unit.get("type") == "true_false":
                options.sort(key=lambda o: o["label"] != "Đúng")
            else:
                shift = i % len(options)
                options = options[shift:] + options[:shift]
            for j, option in enumerate(options, 1):
                option["id"] = stable_id(f"option:{question_id}:{j}")
            quiz["questions"].append({"id": question_id, "type": unit.get("type", "single"), "prompt": unit["ask"],
                                      "explanation": unit["explanation"], "difficulty": draft["difficulty"],
                                      "source": citation, "options": options})
            cards.append({"id": stable_id(f"flashcard:{lesson['id']}:{i}"), "front": unit["recall"],
                          "back": unit["explanation"], "source": citation})
        if draft.get("example"):
            sections.append(f"### Giải thích bổ sung (AI)\n\n{draft['example']}\n\nNguồn: {documents[source['document_id']]['title']}, tr. {source['page_start']}–{source['page_end']}")
        lesson["content_md"] = "\n\n".join(sections)
        lesson["estimated_minutes"] = max(1, math.ceil(len(words(lesson["content_md"])) / 180)) if sections else None
        lesson["quiz"], lesson["flashcards"] = quiz, cards
        lesson["empty_fields"] = empty_fields(lesson)
        destination = root / "data/processed/content/module-01" / (lesson["slug"] + ".json")
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_text(json.dumps(lesson, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        provenance.append({"lesson_id": lesson["id"], "sources": sources,
                           "source_text_sha256": hashlib.sha256(source_text.encode()).hexdigest(),
                           "draft_sha256": hashlib.sha256(json.dumps(draft, ensure_ascii=False, sort_keys=True).encode()).hexdigest()})
    (root / "data/processed/content/provenance.json").write_text(json.dumps(provenance, indent=2) + "\n", encoding="utf-8")
    errors, reports = validate_pilot(root)
    if errors:
        raise ValueError("\n".join(errors))
    report = ["# Độ bao phủ nội dung — pilot module 1", "",
              "30 bài từ Machine Learning nền tảng. Chỉ tài liệu giảng dạy được viết lại bằng tiếng Việt; bản gốc không upload. Nội dung sinh, bản thảo biên tập, provenance và báo cáo JSON chỉ nằm dưới data/ bị Git bỏ qua. Không nhúng nội dung bài/quiz/thẻ vào mã nguồn công khai.", "",
              "Tác giả đọc văn bản trích xuất các trang đã gắn bài, viết bản thảo cục bộ tại data/authoring/module-01.json. scripts/author_content.py đọc lại toàn bộ các trang được dẫn, kiểm tra khoảng trang, gắn UUIDv5 và fingerprint văn bản nguồn, đóng gói bài, rồi chạy validator. Đây là đóng gói bản thảo đã biên tập, không phải công cụ suy luận nội dung tự động. Dùng --draft để nhập bản thảo mới theo cùng định dạng.", "",
              "Thời gian đọc = max(1, ceil(số token từ Unicode trong content_md / 180)) phút; gồm code, công thức và citation. Đây chỉ là thời gian đọc, chưa tính làm quiz/chạy code. Ví dụ số và mã được điều chỉnh mới đặt riêng dưới Giải thích bổ sung (AI); citation cuối mục chỉ chỉ ra cơ sở khái niệm, không khẳng định số liệu ví dụ có trong nguồn.", "",
              "prerequisites rỗng nghĩa là không gắn phụ thuộc bắt buộc từ nguồn; vẫn liệt kê là trường trống. Khó khăn khai thác: công thức PDF có thứ tự ký tự vỡ và watermark; công thức được diễn đạt lại theo ngữ cảnh, không coi text extraction là bản LaTeX chính xác. Pilot giải thích trọng tâm từng chương, không thay mọi bài tập/hình/bảng của sách. Các module 2–10 chưa được biên tập; sync chỉ gửi metadata của các bài đó, bỏ trường sư phạm để không gửi raw extraction và không ghi đè nội dung đã có trên server. Video chưa được bổ sung ở vòng này.", "",
              "Copy check dùng từ Unicode không phân biệt hoa/thường, so với cả nguồn gốc và nguồn đã bỏ watermark. Ngưỡng kỹ thuật ≤40 từ liên tiếp; đạt ngưỡng không tự chứng minh quyền sử dụng hay toàn bộ chất lượng sư phạm.", "",
              "| Bài | Từ | Câu hỏi | Thẻ | Trường trống | Chuỗi trùng dài nhất |", "| --- | ---: | ---: | ---: | --- | ---: |"]
    for r in reports:
        report.append(f"| {r['slug']} | {r['words']} | {r['questions']} | {r['flashcards']} | {', '.join(r['empty_fields']) or 'Không'} | {r['longest_copy']} |")
    report.extend(["", f"Kết quả: {len(reports)} bài, {sum(r['questions'] for r in reports)} câu hỏi, {sum(r['flashcards'] for r in reports)} thẻ; {len(errors)} lỗi; chuỗi trùng dài nhất {max(r['longest_copy'] for r in reports)} từ.", ""])
    (root / "docs/CONTENT_COVERAGE.md").write_text("\n".join(report), encoding="utf-8")
    return reports


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", type=Path, default=ROOT)
    parser.add_argument("--draft", type=Path)
    args = parser.parse_args()
    draft = args.draft or args.root / "data/authoring/module-01.json"
    if not draft.resolve().is_relative_to((args.root / "data").resolve()):
        raise ValueError("Authored teaching drafts must remain under data/")
    reports = author(args.root, draft)
    print(f"Authored and validated {len(reports)} lessons")
    return 0


if __name__ == "__main__":
    sys.exit(main())
