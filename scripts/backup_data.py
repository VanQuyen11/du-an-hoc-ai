import argparse
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import sys

from backup_common import (ROOT, VERSION, CONTENT_TABLES, PERSONAL_COLUMNS, BackupRest, credentials,
                           data_path, json_bytes, secret_values, snapshot, table_rows)
from sync_to_supabase import build_mapping


def offline_content(root):
    processed = Path(root) / "data/processed"
    manifest = json.loads((processed / "courses.json").read_text(encoding="utf-8"))
    authored = [json.loads(path.read_text(encoding="utf-8"))
                for path in sorted((processed / "content").glob("module-*/*.json"))]
    return build_mapping(manifest, authored)


def backup(root=ROOT, output=None, client=None, include_personal=False, offline=False):
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S.%fZ")
    target = data_path(root, output if output is not None else Path(root) / "data/backups" / stamp)
    if target.exists():
        raise ValueError("Thư mục sao lưu đã tồn tại; chọn thư mục mới")
    if offline and include_personal:
        raise ValueError("--offline không có dữ liệu cá nhân; bỏ --include-personal")
    tables = CONTENT_TABLES + (tuple(PERSONAL_COLUMNS) if include_personal else ())
    if offline:
        mapping = offline_content(root)
    else:
        client = client if client is not None else BackupRest(*credentials(root))
        mapping = snapshot(client, tables, include_personal)
    mapping = {table: table_rows(table, mapping.get(table, [])) for table in tables}
    if not include_personal:
        mapping["flashcards"] = [row for row in mapping["flashcards"] if row.get("owner_id") is None]
    files = {table + ".json": json_bytes(rows) for table, rows in mapping.items()}
    storage = [{key: doc.get(key) for key in ("id", "storage_path", "size_bytes", "sha256")} for doc in mapping["documents"]]
    files["storage_manifest.json"] = json_bytes(storage)
    manifest = {"tool": "ai-study-hub-backup", "version": VERSION, "created_at": stamp,
                "include_personal": include_personal, "source": "offline" if offline else "supabase-rest",
                "tables": {table: {"file": table + ".json", "rows": len(rows)} for table, rows in mapping.items()},
                "files": {name: {"sha256": hashlib.sha256(raw).hexdigest(), "bytes": len(raw)} for name, raw in files.items()}}
    files["manifest.json"] = json_bytes(manifest)
    secrets = secret_values(root)
    if client is not None and getattr(client, "key", None):
        secrets.append(client.key)
    if any(secret in raw.decode("utf-8") or json.dumps(secret, ensure_ascii=False)[1:-1] in raw.decode("utf-8")
           for secret in secrets for raw in files.values()):
        raise ValueError("Phát hiện giá trị bí mật trong dữ liệu; không ghi bản sao lưu")
    target.mkdir(parents=True, exist_ok=False)
    for name, raw in files.items():
        data_path(root, target / name).write_bytes(raw)
    return target, manifest


def main():
    parser = argparse.ArgumentParser(description="Sao lưu riêng tư, không tải tệp tài liệu gốc")
    parser.add_argument("--root", type=Path, default=ROOT)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--include-personal", action="store_true")
    parser.add_argument("--offline", action="store_true")
    args = parser.parse_args()
    target, manifest = backup(args.root, args.output, include_personal=args.include_personal, offline=args.offline)
    print("Đã sao lưu vào " + str(target))
    for table, entry in manifest["tables"].items():
        print(f"{table}: {entry['rows']} hàng")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (ValueError, RuntimeError) as exc:
        print("Sao lưu thất bại: " + str(exc), file=sys.stderr)
        sys.exit(1)
    except (OSError, KeyError, TypeError):
        print("Sao lưu thất bại: kiểm tra cấu trúc dữ liệu, quyền đọc/ghi và dung lượng ổ đĩa.", file=sys.stderr)
        sys.exit(1)
