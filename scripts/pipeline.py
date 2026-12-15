import argparse
from collections import Counter
import hashlib
from importlib.metadata import version
import json
import logging
import math
import mimetypes
import os
from pathlib import Path, PurePosixPath
import re
import sys
import unicodedata
import uuid
import zipfile

import pymupdf
import rarfile
from docx import Document


LOG = logging.getLogger("pipeline")
NAMESPACE = uuid.UUID("ff37a493-6531-4885-8396-122e1b0ccca2")
VERSION = 1


def stable_id(value):
    return str(uuid.uuid5(NAMESPACE, value))


def sanitize_path(name):
    name = unicodedata.normalize("NFC", name.replace("\\", "/"))
    if not name or name.startswith("/") or re.match(r"^[A-Za-z]:", name):
        raise ValueError(f"Absolute or empty archive path: {name!r}")
    parts = name.rstrip("/").split("/")
    if any(part in ("", ".", "..") for part in parts):
        raise ValueError(f"Unsafe archive path: {name!r}")
    cleaned = []
    for part in parts:
        part = re.sub(r'[<>:"|?*\x00-\x1f\x7f]', "_", part).rstrip(" .") or "_"
        if re.match(r"^(CON|PRN|AUX|NUL|CONIN\$|CONOUT\$|COM[1-9¹²³]|LPT[1-9¹²³])(?:\.|$)", part, re.I):
            part = "_" + part
        if len(part) > 80:
            suffix = PurePosixPath(part).suffix[:10]
            part = part[:55] + "_" + hashlib.sha256(part.encode()).hexdigest()[:8] + suffix
        cleaned.append(part)
    return PurePosixPath(*cleaned)


def contained(root, relative):
    root = root.resolve()
    result = (root / relative).resolve()
    if not result.is_relative_to(root):
        raise ValueError("Output path escapes data directory")
    return result


def guard_sizes(entries, max_total, max_ratio):
    total = 0
    for size, compressed in entries:
        if size < 0 or compressed < 0:
            raise ValueError("Negative archive size")
        total += size
        if total > max_total:
            raise ValueError("Archive exceeds total uncompressed size limit")
        if size and (compressed == 0 or size / compressed > max_ratio):
            raise ValueError("Archive exceeds per-file compression ratio limit")
    return total


def sha256_file(path):
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for block in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def duplicate_groups(records):
    groups = {}
    for record in records:
        groups.setdefault(record["sha256"], []).append(record)
    return groups


def write_json(path, value):
    text = json.dumps(value, ensure_ascii=False, indent=2) + "\n"
    write_text(path, text)


def write_text(path, text):
    if path.exists() and path.read_text(encoding="utf-8") == text:
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_text(text, encoding="utf-8")
    temporary.replace(path)


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def discover(root):
    excluded = {".git", ".venv", "data", "frontend", "node_modules", "supabase", "docs", "scripts", "tests"}
    found = []
    for path in sorted(root.rglob("*")):
        relative = path.relative_to(root)
        if any(part in excluded or part.startswith(".") for part in relative.parts):
            continue
        if path.is_file() and path.suffix.lower() in {".rar", ".zip", ".pdf", ".docx", ".pptx", ".xlsx", ".html", ".md", ".txt", ".ipynb", ".py", ".png", ".jpg"}:
            found.append({"path": relative.as_posix(), "size_bytes": path.stat().st_size, "extension": path.suffix.lower()})
    return found


def extract(root, args, discovered):
    data = root / "data"
    archive_path = root / args.archive
    pdf_path = root / args.pdf if args.pdf else None
    if pdf_path is None:
        matches = [root / item["path"] for item in discovered if item["extension"] == ".pdf"]
        if len(matches) != 1:
            raise ValueError("Specify --pdf when there is not exactly one external PDF")
        pdf_path = matches[0]
    rarfile.UNRAR_TOOL = args.unrar
    rarfile.USE_EXTRACT_HACK = False
    rarfile.tool_setup(unrar=True, unar=False, bsdtar=False, sevenzip=False, sevenzip2=False)
    records = []
    inventory = {}
    stats = {"new_copies": 0, "reused_copies": 0}

    def ingest(source, name, size, stream):
        safe = sanitize_path(name)
        temporary = contained(data, "raw/pending.part")
        temporary.parent.mkdir(parents=True, exist_ok=True)
        digest = hashlib.sha256()
        count = 0
        try:
            with temporary.open("wb") as output:
                while block := stream.read(min(1024 * 1024, size - count + 1)):
                    count += len(block)
                    if count > size or count > args.max_total_bytes:
                        raise ValueError("Unpacked stream exceeds declared size or limit")
                    output.write(block)
                    digest.update(block)
            if count != size:
                raise ValueError("Unpacked stream does not match declared size")
            sha = digest.hexdigest()
            doc_id = stable_id("document:" + sha)
            canonical = inventory.get(sha)
            if canonical is None:
                relative = Path("raw") / sha / safe.name
                output = contained(data, relative)
                output.parent.mkdir(parents=True, exist_ok=True)
                if output.exists() and sha256_file(output) == sha:
                    stats["reused_copies"] += 1
                else:
                    temporary.replace(output)
                    stats["new_copies"] += 1
                canonical = {"id": doc_id, "sha256": sha, "title": PurePosixPath(name).name,
                             "storage_path": relative.as_posix(), "mime_type": mimetypes.guess_type(safe.name)[0] or "application/octet-stream",
                             "size_bytes": size, "page_count": None, "shareable": False, "sources": []}
                inventory[sha] = canonical
            record = {"source": source, "original_name": name, "sanitized_path": safe.as_posix(), "size_bytes": size,
                      "sha256": sha, "document_id": doc_id, "canonical_path": canonical["storage_path"]}
            records.append(record)
            canonical["sources"].append({"source": source, "original_name": name, "sanitized_path": safe.as_posix()})
        finally:
            temporary.unlink(missing_ok=True)

    with rarfile.RarFile(archive_path) as archive:
        infos = archive.infolist()
        files = [item for item in infos if item.is_file()]
        for info in infos:
            sanitize_path(info.filename)
            if info.is_symlink() or (getattr(info, "file_redir", None) is not None):
                raise ValueError("Archive links are not accepted")
        total = guard_sizes([(info.file_size, info.compress_size) for info in files], args.max_total_bytes, args.max_ratio)
        if archive.needs_password():
            raise ValueError("Encrypted archives are not accepted")
        if args.dry_run:
            LOG.info("Dry run: %d entries, %d files, %d unpacked bytes; external PDF %d bytes", len(infos), len(files), total, pdf_path.stat().st_size)
            return None
        for position, info in enumerate(files, 1):
            LOG.info("Extracting %d/%d: %s", position, len(files), info.filename)
            with archive.open(info) as stream:
                ingest(archive_path.name, info.filename, info.file_size, stream)
    with pdf_path.open("rb") as stream:
        ingest("external", pdf_path.name, pdf_path.stat().st_size, stream)
    groups = duplicate_groups(records)
    manifest = {"version": VERSION, "unique_files": len(groups), "duplicate_occurrences": sum(len(group) - 1 for group in groups.values()),
                "archive": {"path": archive_path.name, "sha256": sha256_file(archive_path),
                "size_bytes": archive_path.stat().st_size, "entries": len(infos), "files": len(files), "unpacked_bytes": total},
                "external_pdf": {"path": pdf_path.name, "sha256": sha256_file(pdf_path), "size_bytes": pdf_path.stat().st_size},
                "limits": {"max_total_bytes": args.max_total_bytes, "max_ratio": args.max_ratio},
                "records": records, "documents": list(inventory.values())}
    write_json(data / "manifests/discovery.json", discovered)
    write_json(data / "manifests/inventory.json", manifest)
    LOG.info("Canonical copies created: %d; existing copies reused: %d; duplicates: %d", stats["new_copies"], stats["reused_copies"], len(records) - len(inventory))
    return manifest


def language(text):
    tokens = re.findall(r"[^\W\d_]+", text.lower())
    counts = Counter(tokens)
    vi = sum(counts[word] for word in ("của", "và", "các", "một", "trong", "được", "cho", "học"))
    en = sum(counts[word] for word in ("the", "and", "of", "to", "in", "is", "for", "with"))
    return {"language": "vi" if vi > en else "en" if en else "und", "vi_markers": vi, "en_markers": en, "method": "stopword-count"}


def publication_evidence(names, metadata):
    evidence = []
    for origin, value in (("filename", names), ("metadata", json.dumps(metadata, ensure_ascii=False))):
        for match in re.finditer(r"z-library[^ /,)]*|1lib\.sk|z-lib\.sk|bibis\.ir|o[’']?reilly|microsoft[_ ]press|packt|manning|wiley|apress|pearson|springer", value, re.I):
            evidence.append(f"{origin}: {match.group()}")
    if metadata.get("title") and "calibre" in (metadata.get("creator", "") + metadata.get("producer", "")).lower():
        evidence.append(f"metadata: ebook/calibre; title={metadata['title']}; author={metadata.get('author', '')} (dấu hiệu ebook, chưa xác minh xuất bản)")
    return sorted(set(evidence))


def analyze_one(root, doc, args):
    path = contained(root / "data", doc["storage_path"])
    suffix = path.suffix.lower()
    chunks = []
    outline = []
    metadata = {}
    no_text = []
    page_count = None
    if suffix == ".pdf":
        with pymupdf.open(path) as pdf:
            if pdf.needs_pass:
                raise ValueError("Encrypted PDF")
            metadata = pdf.metadata or {}
            page_count = len(pdf)
            outline = [{"level": item[0], "title": item[1], "page": item[2], "method": "pdf-bookmark"}
                       for item in pdf.get_toc() if 1 <= item[2] <= page_count]
            for number, page in enumerate(pdf, 1):
                text = page.get_text(sort=True)
                if not text.strip():
                    no_text.append(number)
                chunks.append({"document_id": doc["id"], "page_number": number, "paragraph_index": None, "kind": "page", "text": text})
    elif suffix == ".docx":
        with zipfile.ZipFile(path) as zipped:
            guard_sizes([(i.file_size, i.compress_size) for i in zipped.infolist()], args.max_total_bytes, args.max_ratio)
        word = Document(path)
        metadata = {"title": word.core_properties.title, "author": word.core_properties.author, "subject": word.core_properties.subject}
        for index, paragraph in enumerate(word.paragraphs, 1):
            if not paragraph.text.strip():
                continue
            style = paragraph.style.name if paragraph.style else ""
            heading = style.startswith("Heading") or style == "Title"
            chunks.append({"document_id": doc["id"], "page_number": None, "paragraph_index": index,
                           "kind": "heading" if heading else "paragraph", "style": style, "text": paragraph.text})
            if heading:
                outline.append({"level": int(style.split()[-1]) if style.split()[-1].isdigit() else 1, "title": paragraph.text,
                                "page": None, "paragraph_index": index, "method": "docx-style"})
        for table_index, table in enumerate(word.tables, 1):
            for row_index, row in enumerate(table.rows, 1):
                chunks.append({"document_id": doc["id"], "page_number": None, "paragraph_index": None, "kind": "table-row",
                               "table_index": table_index, "row_index": row_index, "text": " | ".join(cell.text for cell in row.cells)})
    elif suffix == ".txt":
        text = path.read_bytes().decode("utf-8-sig", errors="replace")
        chunks = [{"document_id": doc["id"], "page_number": None, "paragraph_index": 1, "kind": "text", "text": text}]
    text = "\n".join(chunk["text"] for chunk in chunks)
    topics = []
    for topic, pattern in {"Machine Learning": r"machine learning|học máy", "Deep Learning": r"deep learning|học sâu",
                           "NLP": r"\bnlp\b|natural language", "Transformer": r"transformer", "RAG": r"\brag\b|retrieval.augmented",
                           "Fine-tuning": r"fine.tun|\blora\b|\bdpo\b", "Docker": r"docker", "FastAPI": r"fastapi",
                           "vLLM": r"vllm", "AI Agent": r"\bagent\b", "System Design": r"system design|thiết kế hệ thống",
                           "Python": r"\bpython\b", "SQL": r"\bsql\b", "Power BI": r"power bi", "Data Warehouse": r"data warehouse",
                           "KPI": r"\bkpi\b", "JAX": r"\bjax\b"}.items():
        count = len(re.findall(pattern, text, re.I))
        if count:
            topics.append({"topic": topic, "occurrences": count})
    names = " ".join(s["original_name"] for s in doc["sources"])
    evidence = publication_evidence(names, metadata)
    names_list = [PurePosixPath(s["original_name"]).name for s in doc["sources"]]
    core = next((name for name in names_list if re.match(r"(?:0[1-9]|10)_.*\.pdf$|00_Lo_Trinh_Hoc_AI_Engineer\.docx$", name)), None)
    return {"document_id": doc["id"], "sha256": doc["sha256"], "status": "ok" if chunks else "unsupported",
            "page_count": page_count, "pages_without_text": no_text, "metadata": metadata, "outline": outline,
            "language": language(text), "topics": sorted(topics, key=lambda item: -item["occurrences"]),
            "core_name": core, "track": "core" if core else "supplementary", "third_party_evidence": sorted(set(evidence)),
            "chunk_count": len(chunks), "text_characters": len(text), "chunks": chunks}


def analyze(root, manifest, args):
    results = []
    signature = hashlib.sha256((sha256_file(Path(__file__)) + pymupdf.VersionBind + version("python-docx") +
                                str(args.max_total_bytes) + str(args.max_ratio)).encode()).hexdigest()
    for position, doc in enumerate(manifest["documents"], 1):
        LOG.info("Analyzing %d/%d: %s", position, len(manifest["documents"]), doc["title"])
        output = root / "data/extracted" / (doc["id"] + ".json")
        try:
            if sha256_file(contained(root / "data", doc["storage_path"])) != doc["sha256"]:
                raise ValueError("Canonical document hash mismatch before analysis")
            cached = None
            if output.exists() and not getattr(args, "force_analysis", False):
                try:
                    cached = read_json(output)
                except (ValueError, OSError):
                    pass
            if cached and cached.get("analyzer_signature") == signature and cached.get("sha256") == doc["sha256"] and cached.get("status") in {"ok", "unsupported"}:
                result = cached
                LOG.info("Reusing verified extraction: %s", doc["title"])
            else:
                result = analyze_one(root, doc, args)
                result["analyzer_signature"] = signature
        except Exception as exc:
            LOG.exception("Cannot analyze %s", doc["title"])
            result = {"document_id": doc["id"], "status": "error", "error": str(exc), "page_count": None,
                      "pages_without_text": [], "chunks": [], "outline": [], "track": "unknown", "third_party_evidence": []}
        write_json(output, result)
        doc["page_count"] = result["page_count"]
        results.append({key: value for key, value in result.items() if key != "chunks"})
    write_json(root / "data/manifests/analysis.json", results)
    write_json(root / "data/manifests/inventory.json", manifest)
    return results


def main():
    parser = argparse.ArgumentParser(description="Local discovery, safe RAR extraction and document-first course pipeline")
    parser.add_argument("stage", choices=["all", "discover", "extract", "analyze", "build", "validate"], nargs="?", default="all")
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument("--archive", default="Code4Life_AI_Engineer.rar")
    parser.add_argument("--pdf")
    parser.add_argument("--unrar", default=r"C:\Program Files\WinRAR\UnRAR.exe")
    parser.add_argument("--max-total-bytes", type=int, default=1024 * 1024 * 1024)
    parser.add_argument("--max-ratio", type=float, default=200)
    parser.add_argument("--file-limit-bytes", type=int, default=50 * 1024 * 1024)
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--force-analysis", action="store_true")
    parser.add_argument("--verbose", action="store_true")
    args = parser.parse_args()
    logging.basicConfig(level=logging.DEBUG if args.verbose else logging.INFO, format="%(levelname)s %(message)s")
    if args.max_total_bytes <= 0 or not math.isfinite(args.max_ratio) or args.max_ratio <= 0 or args.file_limit_bytes <= 0:
        parser.error("Limits must be positive")
    root = args.root.resolve()
    try:
        if args.stage in {"all", "discover", "extract"}:
            found = discover(root)
            LOG.info("Discovered %d candidate files outside generated directories", len(found))
            if args.stage == "discover":
                if not args.dry_run:
                    write_json(root / "data/manifests/discovery.json", found)
                return 0
            manifest = extract(root, args, found)
        else:
            manifest = read_json(root / "data/manifests/inventory.json")
        if args.dry_run:
            LOG.info("Dry run: no output written; requested stage: %s", args.stage)
            return 0
        if args.stage in {"all", "analyze"}:
            analyze(root, manifest, args)
        if args.stage in {"all", "build"}:
            from course_builder import build
            build(root, manifest, args)
        if args.stage in {"all", "build", "validate"}:
            from course_builder import validate
            validate(root, manifest)
        return 0
    except Exception:
        LOG.exception("Pipeline failed")
        return 1


if __name__ == "__main__":
    sys.exit(main())
