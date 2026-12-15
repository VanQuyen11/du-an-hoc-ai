import argparse
import json
import logging
from pathlib import Path
import subprocess
import sys

from pipeline import read_json, sha256_file, write_json


LOG = logging.getLogger("repeatability")
REPORTS = ("DATA_ANALYSIS.md", "CONTENT_INVENTORY.md", "COURSE_STRUCTURE.md", "CONTENT_COVERAGE.md", "STORAGE_REPORT.md")


def snapshot(root):
    paths = []
    for folder in ("raw", "extracted", "processed"):
        paths.extend(path for path in (root / "data" / folder).rglob("*") if path.is_file())
    paths.extend(root / "data/manifests" / name for name in ("discovery.json", "inventory.json", "analysis.json", "validation.json"))
    paths.extend(root / "docs" / name for name in REPORTS)
    return {path.relative_to(root).as_posix(): sha256_file(path) for path in sorted(paths)}


def main():
    parser = argparse.ArgumentParser(description="Run the real local pipeline twice and compare every deterministic output")
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    root = args.root.resolve()
    if args.dry_run:
        LOG.info("Dry run: would run pipeline all twice and compare hashes; no output written")
        return 0
    try:
        command = [sys.executable, "-B", "-X", "utf8", str(root / "scripts/pipeline.py"), "all", "--root", str(root)]
        baseline = None
        for number in (1, 2):
            log_path = root / "data/manifests" / f"repeatability-pass-{number}.log"
            log_path.parent.mkdir(parents=True, exist_ok=True)
            LOG.info("Running full pipeline pass %d; log: %s", number, log_path)
            with log_path.open("wb") as output:
                subprocess.run(command, cwd=root, stdout=output, stderr=subprocess.STDOUT, check=True, timeout=1800)
            current = snapshot(root)
            if baseline is None:
                baseline = current
            elif current != baseline:
                changed = sorted(path for path in set(baseline) | set(current) if baseline.get(path) != current.get(path))
                raise ValueError("Output changed on second pass: " + json.dumps(changed, ensure_ascii=False))
        manifest = read_json(root / "data/manifests/inventory.json")
        raw_count = sum(path.is_file() for path in (root / "data/raw").rglob("*"))
        if raw_count != len(manifest["documents"]):
            raise ValueError("Raw file count differs from canonical inventory")
        result = {"ok": True, "full_pipeline_runs": 2, "identical_output_files": len(baseline),
                  "raw_files": raw_count, "unique_documents": len(manifest["documents"]),
                  "file_occurrences": len(manifest["records"]), "duplicate_occurrences": manifest["duplicate_occurrences"],
                  "new_duplicate_outputs": 0, "output_sha256": baseline}
        write_json(root / "data/manifests/repeatability.json", result)
        LOG.info("Repeatability passed: %d identical output files, %d canonical files, no duplicate output", len(baseline), raw_count)
        return 0
    except Exception:
        LOG.exception("Repeatability check failed")
        return 1


if __name__ == "__main__":
    sys.exit(main())
