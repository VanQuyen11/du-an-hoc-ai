import argparse
from copy import deepcopy
from pathlib import Path
import sys
from urllib.parse import urlencode

from backup_common import local_environment
from find_videos import (
    QuotaExceededError,
    VIDEO_BATCH_SIZE,
    YOUTUBE_API_BASE,
    YOUTUBE_ID_RE,
    http_json_request,
    redact_secrets,
    utc_now_iso,
    write_json_atomic,
)
from validate_content import ROOT, read_json


def check_video_item_availability(item):
    if item is None:
        return False, "deleted_or_private"
    status = item.get("status") or {}
    snippet = item.get("snippet") or {}
    if status.get("privacyStatus") != "public":
        return False, f"privacy_{status.get('privacyStatus') or 'unknown'}"
    if status.get("uploadStatus") != "processed":
        return False, f"upload_{status.get('uploadStatus') or 'unknown'}"
    if status.get("embeddable") is not True:
        return False, "not_embeddable"
    if snippet.get("liveBroadcastContent") in ("live", "upcoming"):
        return False, f"broadcast_{snippet.get('liveBroadcastContent')}"
    return True, None


def fetch_video_statuses(video_ids, api_key, requester=None, secrets=()):
    requester = requester or http_json_request
    ordered = []
    seen = set()
    for vid in video_ids:
        if isinstance(vid, str) and YOUTUBE_ID_RE.match(vid) and vid not in seen:
            seen.add(vid)
            ordered.append(vid)
    checked = {}
    calls_used = 0
    stopped_reason = None
    for start in range(0, len(ordered), VIDEO_BATCH_SIZE):
        batch = ordered[start:start + VIDEO_BATCH_SIZE]
        if not api_key:
            raise ValueError("YOUTUBE_API_KEY is required to validate videos")
        params = {
            "part": "snippet,contentDetails,status",
            "id": ",".join(batch),
            "key": api_key,
        }
        url = f"{YOUTUBE_API_BASE}/videos?{urlencode(params)}"
        try:
            response = requester(url, method="GET", secrets=secrets)
        except QuotaExceededError as exc:
            stopped_reason = redact_secrets(str(exc), secrets)
            break
        calls_used += 1
        items_by_id = {
            item["id"]: item
            for item in response.get("items", [])
            if isinstance(item, dict) and isinstance(item.get("id"), str)
        }
        for vid in batch:
            checked[vid] = items_by_id.get(vid)
    return checked, calls_used, stopped_reason


def validate_videos(root=ROOT, videos_path=None, write=False, requester=None, env=None, checked_at=None):
    root = Path(root)
    target_path = Path(videos_path) if videos_path else (root / "data/processed/videos.json")
    catalog = read_json(target_path)
    updated = deepcopy(catalog)
    environment = local_environment(root) if env is None else dict(env)
    youtube_key = environment.get("YOUTUBE_API_KEY") or ""
    secrets = (youtube_key,) if youtube_key else ()

    unique_ids = []
    seen = set()
    for lesson in updated.get("lessons", []):
        for video in lesson.get("videos", []):
            vid = video.get("youtube_id")
            if isinstance(vid, str) and vid not in seen:
                seen.add(vid)
                unique_ids.append(vid)

    statuses, calls_used, stopped_reason = fetch_video_statuses(
        unique_ids,
        api_key=youtube_key,
        requester=requester,
        secrets=secrets,
    ) if unique_ids else ({}, 0, None)

    timestamp = checked_at or utc_now_iso()
    changes = []
    verified_count = 0
    unavailable_count = 0
    refreshed_count = 0
    unchecked_count = 0
    seen_changes = set()

    for lesson in updated.get("lessons", []):
        for video in lesson.get("videos", []):
            vid = video.get("youtube_id")
            if vid not in statuses:
                unchecked_count += 1
                continue
            ok, reason = check_video_item_availability(statuses[vid])
            old_status = video.get("status")
            old_verified_at = video.get("verified_at")
            if ok:
                video["status"] = "verified"
                video["verified_at"] = timestamp
                verified_count += 1
                if old_status == "verified" and old_verified_at != timestamp:
                    refreshed_count += 1
            else:
                video["status"] = "unavailable"
                video["verified_at"] = None
                unavailable_count += 1
            if old_status != video["status"] and vid not in seen_changes:
                seen_changes.add(vid)
                changes.append({
                    "youtube_id": vid,
                    "title": video.get("title", ""),
                    "old_status": old_status,
                    "new_status": video["status"],
                    "reason": reason,
                })

    if write:
        write_json_atomic(target_path, updated)

    return {
        "mode": "write" if write else "dry_run",
        "path": str(target_path),
        "unique_videos": len(unique_ids),
        "checked_unique": len(statuses),
        "unchecked_entries": unchecked_count,
        "verified": verified_count,
        "unavailable": unavailable_count,
        "refreshed": refreshed_count,
        "api_calls": calls_used,
        "stopped_reason": stopped_reason,
        "changes": changes,
        "catalog": updated,
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", type=Path, default=ROOT)
    parser.add_argument("--videos", type=Path)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--dry-run", action="store_true")
    mode.add_argument("--write", action="store_true")
    args = parser.parse_args()
    report = validate_videos(root=args.root, videos_path=args.videos, write=args.write)
    prefix = "WRITE" if args.write else "DRY RUN"
    print(
        f"{prefix}: checked={report['checked_unique']}/{report['unique_videos']} "
        f"verified={report['verified']} unavailable={report['unavailable']} "
        f"refreshed={report['refreshed']} changes={len(report['changes'])} api_calls={report['api_calls']}"
    )
    for change in report["changes"]:
        detail = f" ({change['reason']})" if change.get("reason") else ""
        print(f"  {change['youtube_id']}: {change['old_status']} -> {change['new_status']}{detail}")
    if report.get("stopped_reason"):
        print(f"Stopped early: {report['stopped_reason']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
