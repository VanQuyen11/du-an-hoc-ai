from collections import Counter
import logging
from pathlib import Path
import re
import unicodedata

from pipeline import contained, read_json, sha256_file, stable_id, write_json, write_text


LOG = logging.getLogger("pipeline")


def slugify(value):
    value = unicodedata.normalize("NFKD", value.replace("đ", "d").replace("Đ", "D"))
    value = value.encode("ascii", errors="ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", value).strip("-")


def literal_text(text):
    runs = [len(match.group()) for match in re.finditer(r"`+", text)]
    fence = "`" * max(3, max(runs, default=0) + 1)
    return f"{fence}text\n{text.rstrip()}\n{fence}"


def build(root, manifest, args):
    analyses = read_json(root / "data/manifests/analysis.json")
    indexed = {item["document_id"]: item for item in analyses}
    extracted = {doc["id"]: read_json(root / "data/extracted" / (doc["id"] + ".json")) for doc in manifest["documents"]}
    roadmap = next((a for a in analyses if a.get("core_name") == "00_Lo_Trinh_Hoc_AI_Engineer.docx"), None)
    if not roadmap:
        raise ValueError("Core roadmap was not analyzed")
    roadmap_chunks = extracted[roadmap["document_id"]]["chunks"]
    course_id = stable_id("course:ai-engineer")
    payload = {"courses": [{"id": course_id, "slug": "ai-engineer", "title": roadmap["metadata"]["title"],
                            "description": roadmap_chunks[1]["text"], "level": None, "estimated_minutes": None, "position": 1}],
               "modules": [], "lessons": [], "documents": [], "lesson_sources": [], "videos": [], "lesson_videos": []}
    coverage = []
    outline_details = []
    for doc in manifest["documents"]:
        analysis = indexed[doc["id"]]
        payload["documents"].append({key: analysis.get("page_count") if key == "page_count" else value
                                     for key, value in doc.items() if key != "sources"})
    core = sorted((a for a in analyses if a.get("core_name", "") and a["core_name"].endswith(".pdf")), key=lambda a: a["core_name"])
    if len(core) != 10:
        raise ValueError(f"Expected ten numbered core PDFs, found {len(core)}")
    for position, analysis in enumerate(core, 1):
        doc_id = analysis["document_id"]
        module_slug = slugify(Path(analysis["core_name"]).stem)
        module_id = stable_id("module:" + module_slug)
        module = {"id": module_id, "course_id": course_id, "slug": module_slug, "title": analysis["metadata"].get("title") or Path(analysis["core_name"]).stem,
                  "description": analysis["metadata"].get("subject", ""), "position": position}
        payload["modules"].append(module)
        headings = [item for item in analysis["outline"] if item["level"] == 1]
        chapters = [item for item in headings if re.match(r"^\d+\s", item["title"])]
        if not chapters:
            raise ValueError(f"No topic outline found for {analysis['core_name']}")
        covered = set()
        module_lessons = []
        for lesson_position, chapter in enumerate(chapters, 1):
            start = chapter["page"]
            next_pages = [item["page"] for item in headings if item["page"] > start]
            end = min(next_pages) - 1 if next_pages else analysis["page_count"]
            title = chapter["title"]
            lesson_slug = slugify(title)
            lesson_id = stable_id("lesson:" + module_slug + ":" + lesson_slug)
            covered.update(range(start, end + 1))
            pages = [chunk for chunk in extracted[doc_id]["chunks"] if chunk["page_number"] is not None and start <= chunk["page_number"] <= end]
            page_text = "\n\n".join(f"### Trang {chunk['page_number']}\n\n{literal_text(chunk['text'])}" for chunk in pages if chunk["text"].strip())
            content_md = f"## {title}\n\nNguồn: {doc_id}, trang {start}–{end}. Văn bản trích xuất nguyên trạng, chưa biên tập.\n\n{page_text}"
            lesson = {"id": lesson_id, "module_id": module_id, "slug": lesson_slug, "title": title, "summary": "", "objectives": [],
                      "prerequisites": [], "content_md": content_md, "key_takeaways": [], "estimated_minutes": None, "difficulty": None, "position": lesson_position}
            payload["lessons"].append(lesson)
            source = {"lesson_id": lesson_id, "document_id": doc_id, "page_start": start, "page_end": end}
            payload["lesson_sources"].append(source)
            subtopics = [item for item in analysis["outline"] if item["level"] > 1 and start <= item["page"] <= end]
            module_lessons.append({"lesson_id": lesson_id, "title": title, "document_id": doc_id, "page_start": start, "page_end": end, "subtopics": subtopics})
        coverage.append({"document_id": doc_id, "page_count": analysis["page_count"], "covered_pages": sorted(covered),
                         "unmapped_pages": sorted(set(range(1, analysis["page_count"] + 1)) - covered)})
        outline_details.append({"module_id": module_id, "title": module["title"], "lessons": module_lessons})
    missing = {"summary": [l["id"] for l in payload["lessons"] if not l["summary"]],
               "objectives": [l["id"] for l in payload["lessons"] if not l["objectives"]],
               "prerequisites": [l["id"] for l in payload["lessons"] if not l["prerequisites"]],
               "key_takeaways": [l["id"] for l in payload["lessons"] if not l["key_takeaways"]],
               "estimated_minutes": [l["id"] for l in payload["lessons"] if l["estimated_minutes"] is None],
               "difficulty": [l["id"] for l in payload["lessons"] if l["difficulty"] is None],
               "videos": [l["id"] for l in payload["lessons"]]}
    write_json(root / "data/processed/courses.json", payload)
    write_json(root / "data/processed/course_outline.json", {"roadmap_document_id": roadmap["document_id"],
                "roadmap_paragraphs": roadmap_chunks, "modules": outline_details})
    write_json(root / "data/processed/coverage.json", {"core_documents": coverage, "missing_lesson_fields": missing,
                "supplementary_document_ids": [a["document_id"] for a in analyses if a["track"] == "supplementary"],
                "course_missing_fields": ["level", "estimated_minutes"], "content_state": "verbatim-page-extraction-not-edited-lessons"})
    reports(root, manifest, analyses, payload, outline_details, coverage, missing, args)
    LOG.info("Built %d course, %d modules, %d topic lessons", len(payload["courses"]), len(payload["modules"]), len(payload["lessons"]))


def cell(value):
    return str(value).replace("|", "\\|").replace("\n", " ").replace("\r", " ")


def table(headers, rows):
    return "\n".join(["| " + " | ".join(headers) + " |", "| " + " | ".join("---" for _ in headers) + " |"] +
                     ["| " + " | ".join(cell(value) for value in row) + " |" for row in rows])


def byte_size(size):
    return f"{size:,} byte ({size / 1024**2:.2f} MiB)"


def page_list(pages):
    if not pages:
        return "Không có"
    runs = []
    start = end = pages[0]
    for page in pages[1:]:
        if page == end + 1:
            end = page
        else:
            runs.append(str(start) if start == end else f"{start}–{end}")
            start = end = page
    runs.append(str(start) if start == end else f"{start}–{end}")
    return ", ".join(runs)


def reports(root, manifest, analyses, payload, details, coverage, missing, args):
    documents = manifest["documents"]
    indexed = {a["document_id"]: a for a in analyses}
    doc_index = {d["id"]: d for d in documents}
    total_bytes = sum(r["size_bytes"] for r in manifest["records"])
    unique_bytes = sum(d["size_bytes"] for d in documents)
    duplicates = len(manifest["records"]) - len(documents)
    no_text = sum(len(a["pages_without_text"]) for a in analyses)
    total_pages = sum(a["page_count"] or 0 for a in analyses)
    core_pages = sum(item["page_count"] for item in coverage)
    mapped_pages = sum(len(item["covered_pages"]) for item in coverage)
    types = Counter(Path(d["storage_path"]).suffix for d in documents)
    statuses = Counter(a["status"] for a in analyses)
    languages = Counter(a.get("language", {}).get("language", "und") for a in analyses)
    textless_rows = [[doc_index[a["document_id"]]["title"], a["document_id"], page_list(a["pages_without_text"])] for a in analyses if a["pages_without_text"]]
    analysis_report = f"""# Phân tích dữ liệu thực tế

Báo cáo được sinh từ manifest và kết quả trích xuất cục bộ; không gọi AI, OCR hoặc dịch vụ cloud. Không thực thi mã, liên kết hay chỉ thị trong tài liệu.

## Đầu vào và phát hiện

- RAR: `{manifest['archive']['path']}`, {byte_size(manifest['archive']['size_bytes'])}, {manifest['archive']['entries']} entry, {manifest['archive']['files']} file, {manifest['archive']['entries'] - manifest['archive']['files']} thư mục.
- SHA-256 RAR: `{manifest['archive']['sha256']}`.
- PDF ngoài RAR: `{manifest['external_pdf']['path']}`, {byte_size(manifest['external_pdf']['size_bytes'])}; đã trích xuất đầy đủ {indexed[next(d['id'] for d in documents if d['sha256'] == manifest['external_pdf']['sha256'])]['page_count']} trang.
- SHA-256 PDF ngoài RAR: `{manifest['external_pdf']['sha256']}`.
- {len(manifest['records'])} lượt file; {len(documents)} file duy nhất; {duplicates} lượt trùng SHA-256.
- Dung lượng giải nén RAR: {byte_size(manifest['archive']['unpacked_bytes'])}; cộng PDF ngoài: {byte_size(total_bytes)}; sau khử trùng: {byte_size(unique_bytes)}.
- Loại file duy nhất: {dict(sorted(types.items()))}.
- Tổng PDF: {total_pages} trang; {no_text} trang không có văn bản khi `get_text(sort=True).strip()` rỗng. Đây không phải kết luận tất cả các trang đó đều là scan; có thể là trang trắng hoặc ảnh.
- Trạng thái phân tích: {dict(statuses)}. DOCX không có phân trang tin cậy: `page_number=null`, định vị bằng paragraph/table index.

## Phương pháp và giới hạn

Mỗi PDF có một chunk/trang với document_id và số trang vật lý bắt đầu từ 1. DOCX trích xuất từng đoạn, style heading và dòng bảng. TXT chỉ đọc nội dung như dữ liệu. File drawio chỉ kiểm kê, chưa phân tích sơ đồ. Ngôn ngữ là suy đoán bằng số từ chỉ dấu Việt/Anh, không phải đánh giá ngôn ngữ chuyên nghiệp: {dict(languages)}; số chỉ dấu nằm trong analysis.json.

Chủ đề chỉ được ghi khi regex tìm thấy trong văn bản thực; số lần xuất hiện không đo mức độ hiểu hay chất lượng. Mục lục PDF lấy từ bookmark, heading DOCX lấy từ style. Văn bản trích xuất còn watermark, xuống dòng và lỗi mã hóa của nguồn; công thức, bảng và hình PDF chưa được tái dựng ngữ nghĩa. Không OCR ở vòng này.

## Nhánh nội dung

Roadmap DOCX và 10 PDF đánh số là nhánh chính, xác minh bằng tên và nội dung mục lục. Các tập lần lượt bao phủ học máy, học sâu/NLP, Transformer, GenAI/RAG, fine-tuning, Docker, FastAPI, vLLM, agent và thiết kế hệ thống. Docker và FastAPI ở đây là chủ đề học, không phải dịch vụ dùng để vận hành website.

{table(['Tài liệu', 'Nhánh', 'Ngôn ngữ (heuristic)', 'Mục lục/heading', 'Chủ đề tìm thấy trong văn bản'], [[d['title'], indexed[d['id']]['track'], indexed[d['id']].get('language', {}).get('language', 'und'), len(indexed[d['id']]['outline']), ', '.join(t['topic'] + ' (' + str(t['occurrences']) + ')' for t in indexed[d['id']].get('topics', [])[:6])] for d in documents])}

## Trang không có text layer

{table(['Tài liệu', 'Document ID', 'Trang vật lý'], textless_rows) if textless_rows else 'Không phát hiện trang rỗng văn bản.'}

## File chưa xử lý hoặc lỗi

{table(['Tài liệu', 'Trạng thái', 'Chi tiết'], [[doc_index[a['document_id']]['title'], a['status'], a.get('error', 'Chưa hỗ trợ trích xuất định dạng này')] for a in analyses if a['status'] != 'ok'])}

## Khả năng chạy lại và an toàn

`scripts/pipeline.py` hỗ trợ all/discover/extract/analyze/build/validate, --dry-run, --root, --archive, --pdf, --unrar, --max-total-bytes, --max-ratio, --file-limit-bytes, --force-analysis và --verbose. Manifest giữ toàn bộ tên gốc và đường dẫn đã làm sạch; bản chuẩn lưu trong data/raw theo SHA-256. Chặn đường dẫn tuyệt đối, traversal, symlink/redirection, ký tự Windows không hợp lệ và stream vượt kích thước khai báo; kiểm tra CRC bằng rarfile/UnRAR. Giới hạn giải nén {byte_size(manifest['limits']['max_total_bytes'])}, tỷ lệ mỗi file {manifest['limits']['max_ratio']}:1, kiểm tra trước khi ghi file. Lần chạy lại dùng cùng ID, xác minh hash bản chuẩn và ghi đè đầu ra xác định; lỗi dừng hoặc được ghi rõ theo tài liệu, không retry lỗi dữ liệu. Bước phân tích tái dùng chunk đã đo khi hash nguồn, hash mã phân tích, phiên bản thư viện và các giới hạn trùng khớp; --force-analysis bắt buộc đọc lại tài liệu. Không thay đổi nguồn.

`scripts/check_repeatability.py` chạy all hai lần, so hash mọi file raw/extracted/processed, manifest chính và năm báo cáo dữ liệu; kết quả cùng log từng lần nằm ở data/manifests/repeatability.json và repeatability-pass-1.log/repeatability-pass-2.log. --dry-run không ghi đầu ra.
"""
    write_text(root / "docs/DATA_ANALYSIS.md", analysis_report)
    inventory_report = f"""# Kiểm kê nội dung

{len(documents)} file chuẩn đại diện {len(manifest['records'])} lượt file; {duplicates} lượt trùng. SHA-256 đầy đủ, đường dẫn chuẩn và mọi tên gốc nằm trong `data/manifests/inventory.json` (bị Git bỏ qua). Mọi `shareable=false`; chưa upload. Cột dấu hiệu sách/nguồn tải chỉ dựa trên tên file hoặc metadata; calibre kèm tiêu đề là dấu hiệu ebook, chưa xác minh nhà xuất bản. Không kết luận quyền sử dụng; chủ sở hữu quyết định việc chia sẻ.

{table(['Document ID', 'Tên chuẩn', 'Byte', 'Trang PDF', 'Số tên nguồn', 'Nhánh', 'Dấu hiệu sách xuất bản bên thứ ba/nguồn tải'], [[d['id'], d['title'], d['size_bytes'], indexed[d['id']]['page_count'] or 'Không xác định/không áp dụng', len(d['sources']), indexed[d['id']]['track'], '; '.join(indexed[d['id']]['third_party_evidence']) or 'Chưa có dấu hiệu theo tên/metadata'] for d in documents])}

## Những lượt file trùng

{table(['Document ID chuẩn', 'Nguồn', 'Tên gốc'], [[d['id'], s['source'], s['original_name']] for d in documents if len(d['sources']) > 1 for s in d['sources']])}
"""
    write_text(root / "docs/CONTENT_INVENTORY.md", inventory_report)
    structure = ["# Cấu trúc khóa học từ tài liệu", "", f"{len(payload['courses'])} khóa học: **{payload['courses'][0]['title']}**; {len(details)} module; {len(payload['lessons'])} bài học. JSON `data/processed/courses.json` gồm các mảng tương ứng bảng courses/modules/lessons/documents/lesson_sources/videos/lesson_videos; không có chapters.", "",
                 "Mỗi module tương ứng một PDF chính; mỗi bài tương ứng một bookmark cấp 1 có số chương. Điểm kết thúc ngay trước bookmark cấp 1 kế tiếp; không chia theo số trang cố định. Mục tài liệu tham khảo không tạo bài học. Phụ lục có số chương giữ thành bài đọc nguồn. Chỉ dùng số trang vật lý đo bởi PyMuPDF, không dùng nhãn trang in. Roadmap DOCX được lưu theo paragraph trong course_outline.json; không gán số trang giả.", "",
                 "content_md lưu văn bản nguồn theo từng trang trong khối literal để không thực thi HTML/mã có trong nguồn; đây là nội dung trích xuất chưa biên tập. Các trường sư phạm chưa đủ căn cứ để trích xuất tin cậy để trống và được liệt kê trong CONTENT_COVERAGE.md. ID khóa/module/bài dùng UUIDv5 từ slug/chủ đề, không phụ thuộc số trang; ID tài liệu dùng SHA-256. Đổi tên chủ đề có thể sinh ID bài mới và cần rà soát trước import để bảo toàn tiến độ."]
    for module in details:
        structure += ["", "## " + module["title"], "", table(["Bài học (tên bookmark)", "Document ID", "Trang"], [[l["title"], l["document_id"], f"{l['page_start']}–{l['page_end']}" ] for l in module["lessons"]])]
    write_text(root / "docs/COURSE_STRUCTURE.md", "\n".join(structure) + "\n")
    coverage_report = f"""# Độ bao phủ nội dung

## Bao phủ nguồn

- {len(documents)} file đã kiểm kê; {statuses.get('ok', 0)} file đã trích xuất, {statuses.get('unsupported', 0)} file định dạng chưa hỗ trợ, {statuses.get('error', 0)} file lỗi.
- {total_pages} trang PDF duy nhất; {total_pages - no_text} trang có ít nhất một ký tự văn bản; {no_text} trang rỗng text. Danh sách trang cần xem xét/OCR nằm trong DATA_ANALYSIS.md và analysis.json.
- 11 tài liệu chính gồm roadmap DOCX và 10 PDF; {len(documents) - 11} file bổ sung, gồm PDF ngoài RAR. File bổ sung được phân tích/kiểm kê, chưa biến thành khóa học riêng. Không coi chúng là đã bao phủ về giảng dạy.
- 10 PDF chính có {core_pages} trang; {mapped_pages} trang được gắn citation cho bài học ({mapped_pages / core_pages * 100:.2f}%). Đây là độ bao phủ vị trí nguồn, không phải đánh giá đầy đủ kiến thức.
- Mỗi bài có ít nhất một document_id và page_start/page_end hợp lệ. Roadmap DOCX không có page range, dùng như cấu hình thứ tự và tham chiếu paragraph, không làm citation bài học có trang giả.

{table(['Tài liệu', 'Tổng trang', 'Trang đã gắn bài', 'Trang chưa gắn bài (bìa, mở đầu, mục lục/tham khảo)'], [[doc_index[c['document_id']]['title'], c['page_count'], len(c['covered_pages']), page_list(c['unmapped_pages'])] for c in coverage])}

## Trường còn trống / việc còn thiếu

{table(['Trường bài học', 'Số bài thiếu', 'Lý do'], [[field, len(ids), 'Chưa suy ra/trích xuất riêng đáng tin cậy ở vòng 0–1; không tự tạo'] for field, ids in missing.items()])}

Danh sách ID bài thiếu từng trường lưu tại `data/processed/coverage.json`. level và estimated_minutes của khóa học để null. objectives/prerequisites/key_takeaways là mảng rỗng; summary là chuỗi rỗng; difficulty/estimated_minutes là null. Các đoạn mục tiêu/điều kiện đầu vào ở cấp tài liệu vẫn còn trong bản trích xuất, chưa tự chuyển thành mục tiêu từng bài.

Nội dung bài là văn bản nguồn chưa biên tập, còn watermark và công thức/bảng có thể bị vỡ. Chưa có giải thích mới, bài tập có chấm điểm, quiz, flashcard, đáp án đã xác minh, video đã xác minh, đánh giá quan hệ tiên quyết hay kiểm định chuyên môn. Bài tập và mã vốn có trong chương chỉ được giữ như văn bản; không thực thi. OCR, tái dựng hình/bảng/công thức, biên tập giáo án và quyền chia sẻ cần vòng sau. Không có video giả hoặc kết quả AI tạo thay nguồn.
"""
    write_text(root / "docs/CONTENT_COVERAGE.md", coverage_report)
    payload_size = (root / "data/processed/courses.json").stat().st_size
    extracted_size = sum(p.stat().st_size for p in (root / "data/extracted").glob("*.json"))
    over = [d for d in documents if d["size_bytes"] > args.file_limit_bytes]
    storage = f"""# Báo cáo dung lượng

## Dữ liệu đo tại máy

{table(['Chỉ số', 'Giá trị'], [['File trong RAR', manifest['archive']['files']], ['Lượt file kể cả PDF ngoài', len(manifest['records'])], ['File duy nhất', len(documents)], ['Lượt file trùng', duplicates], ['RAR gốc (chỉ lưu local)', byte_size(manifest['archive']['size_bytes'])], ['Dung lượng giải nén RAR', byte_size(manifest['archive']['unpacked_bytes'])], ['Tổng trước khử trùng + PDF ngoài', byte_size(total_bytes)], ['Tổng bản chuẩn sau khử trùng', byte_size(unique_bytes)], ['Tiết kiệm do khử trùng', byte_size(total_bytes - unique_bytes)], ['File vượt ngưỡng cục bộ', len(over)], ['Ngưỡng cấu hình cho mỗi file', byte_size(args.file_limit_bytes)], ['File lớn nhất', byte_size(max(d['size_bytes'] for d in documents))], ['Dung lượng đã upload', '0 byte'], ['Dung lượng nguồn nếu sau này được phép upload tất cả bản chuẩn', byte_size(unique_bytes)], ['JSON nội dung sẵn sàng ánh xạ DB', byte_size(payload_size)], ['JSON trích xuất để local', byte_size(extracted_size)], ['Search index đã xây', '0 byte (chưa xây)']])}

Ngưỡng mỗi file ở đây là cấu hình local (50 MiB mặc định, đồng bộ bucket migration), không phải tuyên bố về hạn mức dịch vụ hiện hành. Danh sách vượt ngưỡng: {', '.join(d['title'] for d in over) or 'không có'}. Tất cả tài liệu `shareable=false`, nên dung lượng được duyệt chia sẻ hiện tại là 0 byte. Không upload RAR, dữ liệu trùng hoặc nội dung chưa được chủ sở hữu duyệt.

## Database và search

Chưa provision database; dung lượng vật lý bảng/index/WAL chưa xác định. {byte_size(payload_size)} là kích thước payload JSON thực đo, chỉ là mốc lập ngân sách, không phải dung lượng PostgreSQL dự đoán chính xác. Dữ liệu nguồn không nhân bản theo người học. Search/embedding chưa xây nên chưa có ước tính có căn cứ về index; cần đo sau khi chọn tokenizer/index và nhập thử local.

## Mô hình băng thông và rủi ro

Kịch bản mỗi người tải toàn bộ bản chuẩn đúng một lần, không cache: 5 người = {byte_size(unique_bytes * 5)}; 20 người = {byte_size(unique_bytes * 20)}. Đây chỉ là phép nhân theo giả định, không phải lưu lượng quan sát. Chỉ tải tài liệu đang mở, dùng signed URL ngắn hạn, range/lazy loading và cache phù hợp; không tải trước cả thư viện.

Ngân sách nội bộ 800 MiB: bộ nguồn duy nhất chiếm {unique_bytes / (800 * 1024**2) * 100:.2f}%, chưa gồm nội dung biên tập, database/index, thumbnail và bản sao lưu. Chưa kiểm tra hạn mức cloud hiện hành vì không liên hệ dịch vụ trong vòng này; cần xác minh từ nhà cung cấp trước upload. Quyền chia sẻ, tải lặp, signed URL bị chuyển tiếp, PDF lớn và OCR làm tăng dung lượng là các điểm cần rà soát. Không chia nhỏ/nén mất dữ liệu hoặc thay đổi số trang ở vòng này; video không tải về Storage.
"""
    write_text(root / "docs/STORAGE_REPORT.md", storage)


def validate(root, manifest):
    payload = read_json(root / "data/processed/courses.json")
    docs = {doc["id"]: doc for doc in payload["documents"]}
    for key in ("courses", "modules", "lessons", "documents", "videos"):
        ids = [item["id"] for item in payload[key]]
        if len(ids) != len(set(ids)):
            raise ValueError(f"Duplicate IDs in {key}")
    if len({doc["sha256"] for doc in docs.values()}) != len(docs):
        raise ValueError("Duplicate document hashes")
    course_ids = {item["id"] for item in payload["courses"]}
    module_ids = {item["id"] for item in payload["modules"]}
    lesson_ids = {item["id"] for item in payload["lessons"]}
    if any(m["course_id"] not in course_ids for m in payload["modules"]) or any(l["module_id"] not in module_ids for l in payload["lessons"]):
        raise ValueError("Broken hierarchy reference")
    for key, parent in (("modules", "course_id"), ("lessons", "module_id")):
        values = [(item[parent], item["slug"]) for item in payload[key]]
        if len(values) != len(set(values)):
            raise ValueError(f"Duplicate sibling slug in {key}")
    cited = set()
    source_keys = set()
    for source in payload["lesson_sources"]:
        key = (source["lesson_id"], source["document_id"], source["page_start"])
        if key in source_keys:
            raise ValueError("Duplicate lesson source")
        source_keys.add(key)
        doc = docs[source["document_id"]]
        if source["lesson_id"] not in lesson_ids or not doc["page_count"] or not 1 <= source["page_start"] <= source["page_end"] <= doc["page_count"]:
            raise ValueError("Invalid citation")
        cited.add(source["lesson_id"])
    if cited != lesson_ids:
        raise ValueError("Lessons without valid citations")
    for doc in docs.values():
        path = contained(root / "data", doc["storage_path"])
        if path.stat().st_size != doc["size_bytes"] or sha256_file(path) != doc["sha256"]:
            raise ValueError("Canonical document integrity failure")
    for source in (manifest["archive"], manifest["external_pdf"]):
        if sha256_file(root / source["path"]) != source["sha256"]:
            raise ValueError("Original input changed")
    analyses = read_json(root / "data/manifests/analysis.json")
    if any(a["status"] == "error" for a in analyses):
        raise ValueError("Document analysis contains errors")
    if any(d["shareable"] for d in docs.values()):
        raise ValueError("Shareable documents require owner review")
    result = {"ok": True, "courses": len(course_ids), "modules": len(module_ids), "lessons": len(lesson_ids),
              "documents": len(docs), "lesson_sources": len(source_keys), "original_hashes_unchanged": True}
    write_json(root / "data/manifests/validation.json", result)
    LOG.info("Validation passed: %s", result)
