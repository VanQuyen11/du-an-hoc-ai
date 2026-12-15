import argparse
import hashlib
import json
from pathlib import Path
import sys

from backup_common import (ROOT, VERSION, ALL_KEYS, CONTENT_TABLES, PERSONAL_COLUMNS,
                           READ_ONLY_HISTORY, RESTORE_ORDER, BackupRest, credentials, data_path,
                           row_key, snapshot, table_rows, timestamp)


def load_backup(root, folder):
    folder = data_path(root, folder)
    manifest = json.loads(data_path(root, folder / "manifest.json").read_text(encoding="utf-8"))
    if manifest.get("version") != VERSION or manifest.get("tool") != "ai-study-hub-backup" or type(manifest.get("include_personal")) is not bool:
        raise ValueError("Manifest không được hỗ trợ")
    expected = set(CONTENT_TABLES) | (set(PERSONAL_COLUMNS) if manifest["include_personal"] else set())
    if set(manifest["tables"]) != expected:
        raise ValueError("Danh sách bảng không hợp lệ")
    names = {table + ".json" for table in expected} | {"storage_manifest.json"}
    if set(manifest["files"]) != names:
        raise ValueError("Danh sách tệp không hợp lệ")
    verified = {}
    for name in sorted(names):
        raw = data_path(root, folder / name).read_bytes()
        entry = manifest["files"][name]
        if hashlib.sha256(raw).hexdigest() != entry["sha256"] or len(raw) != entry["bytes"]:
            raise ValueError("Checksum không khớp: " + name)
        verified[name] = json.loads(raw)
    mapping = {}
    for table in RESTORE_ORDER:
        if table not in expected:
            continue
        entry = manifest["tables"][table]
        if entry["file"] != table + ".json":
            raise ValueError("Tên tệp bảng không hợp lệ")
        rows = verified[entry["file"]]
        projected = table_rows(table, rows)
        if projected != rows or len(rows) != entry["rows"]:
            raise ValueError("Cột hoặc số hàng không hợp lệ: " + table)
        if table == "flashcards" and not manifest["include_personal"] and any(row.get("owner_id") is not None for row in rows):
            raise ValueError("Bản sao lưu không được chứa thẻ cá nhân")
        if table == "learning_progress":
            for row in rows:
                timestamp(row.get("updated_at"))
        mapping[table] = rows
    storage = [{key: doc.get(key) for key in ("id", "storage_path", "size_bytes", "sha256")} for doc in mapping["documents"]]
    if verified["storage_manifest.json"] != storage:
        raise ValueError("Bản kê storage không khớp documents")
    return mapping, manifest


def plan_restore(mapping, existing):
    plan = {}
    for table in RESTORE_ORDER:
        if table not in mapping:
            continue
        old = {row_key(table, row): row for row in table_rows(table, existing.get(table, []))}
        counts = {"inserts": 0, "updates": 0, "unchanged": 0, "newer_skipped": 0}
        changes = []
        for row in table_rows(table, mapping[table]):
            before = old.get(row_key(table, row))
            if table == "flashcards" and before and before.get("owner_id") != row.get("owner_id"):
                raise ValueError("Không được thay đổi chủ sở hữu flashcard")
            if table == "learning_progress" and before and timestamp(before.get("updated_at")) > timestamp(row.get("updated_at")):
                counts["unchanged"] += 1
                counts["newer_skipped"] += 1
                continue
            action = "inserts" if before is None else "unchanged" if all(before.get(k) == v for k, v in row.items()) else "updates"
            counts[action] += 1
            if action != "unchanged":
                changes.append({"row": row, "before": before})
        plan[table] = {**counts, "changes": changes}
    return plan


def apply_restore(client, plan):
    blocked = [table for table, entry in plan.items() if table in READ_ONLY_HISTORY and entry["changes"]]
    if blocked:
        raise ValueError("Migration 0004 cấm service_role ghi lịch sử: " + ", ".join(blocked) + ". Cần quản trị DB khôi phục riêng; chưa ghi bảng nào.")
    for table in RESTORE_ORDER:
        for change in plan.get(table, {}).get("changes", []):
            row, before = change["row"], change["before"]
            query = {"on_conflict": ",".join(ALL_KEYS[table])}
            special = table in ("learning_progress", "flashcards")
            client.request(table, query, "POST", [row],
                           {"Prefer": "resolution=" + ("ignore-duplicates" if special else "merge-duplicates") + ",return=minimal"})
            if not special:
                continue
            query = {key: "eq." + str(row[key]) for key in ALL_KEYS[table]}
            if table == "learning_progress":
                query["updated_at"] = "lte." + row["updated_at"]
                if before is None:
                    query["updated_at"] = "lt." + row["updated_at"]
                if before:
                    query["and"] = "(updated_at.eq." + before["updated_at"] + ")"
            else:
                query["owner_id"] = "is.null" if row.get("owner_id") is None else "eq." + row["owner_id"]
            changed = client.request(table, query, "PATCH", row, {"Prefer": "return=representation"})
            if table == "flashcards" and (not isinstance(changed, list) or len(changed) != 1):
                raise RuntimeError("Chủ sở hữu flashcard đã thay đổi; dừng khôi phục")
            if table == "learning_progress" and not changed and before:
                print("learning_progress: bỏ qua hàng đã thay đổi hoặc không cũ hơn bản sao lưu")


def restore(root, folder, client=None, existing=None, apply=False):
    mapping, manifest = load_backup(root, folder)
    if existing is None:
        client = client if client is not None else BackupRest(*credentials(root))
        existing = snapshot(client, mapping, include_personal=True)
    plan = plan_restore(mapping, existing)
    print("APPLY" if apply else "DRY RUN: không ghi dữ liệu")
    for table, entry in plan.items():
        print(f"{table}: inserts={entry['inserts']} updates={entry['updates']} unchanged={entry['unchanged']} newer_skipped={entry['newer_skipped']}")
    if apply:
        if client is None:
            raise ValueError("--apply cần kết nối Supabase")
        apply_restore(client, plan)
    return plan


def main():
    parser = argparse.ArgumentParser(description="Khôi phục sau khi kiểm tra checksum; mặc định chỉ xem trước")
    parser.add_argument("backup", type=Path)
    parser.add_argument("--root", type=Path, default=ROOT)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--dry-run", action="store_true")
    mode.add_argument("--apply", action="store_true")
    parser.add_argument("--existing", type=Path)
    args = parser.parse_args()
    if args.existing and args.apply:
        raise ValueError("--existing chỉ dùng khi chạy thử ngoại tuyến")
    existing = None
    if args.existing:
        existing, _ = load_backup(args.root, args.existing)
        print("So sánh ngoại tuyến với bản sao lưu đã kiểm tra checksum")
    restore(args.root, args.backup, existing=existing, apply=args.apply)
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (ValueError, RuntimeError) as exc:
        print(str(exc), file=sys.stderr)
        sys.exit(1)
    except (OSError, KeyError, TypeError):
        print("Không đọc được bản sao lưu hoặc cấu trúc manifest không hợp lệ", file=sys.stderr)
        sys.exit(1)
