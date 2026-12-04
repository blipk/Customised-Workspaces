#!/usr/bin/env bash
# Makes the annotated screenshots of the documentation (doc/guide/*.png).
#
# 1. docimages.py writes the wallpapers of the documentation session.
# 2. testing/e2e/run.sh runs capture.js in an isolated headless GNOME Shell, with the
#    extension from this working tree and the fixtures of this directory. The virtual
#    monitor is 3840x2160, and capture.js sets its scale to 2. capture.js writes the
#    screenshots and a manifest.
# 3. docimages.py draws the annotated images from the manifest.
#
# The desktop session of the user is not changed. See testing/screenshots/README.md.

set -uo pipefail

SCREENSHOTS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "$SCREENSHOTS_DIR/../.." && pwd)"
E2E_RUNNER="$REPO_DIR/testing/e2e/run.sh"
IMAGE_TOOL="$SCREENSHOTS_DIR/docimages.py"
OUTPUT_DIR="$SCREENSHOTS_DIR/out"
WALLPAPER_DIR="$OUTPUT_DIR/wallpapers"
SESSION_DIR="$OUTPUT_DIR/session"
MANIFEST_FILE="$SESSION_DIR/manifest.json"
VIRTUAL_MONITOR="3840x2160"

EXIT_PASS=0
EXIT_FAIL=1
EXIT_SETUP_ERROR=2

IMAGE_DIR="$REPO_DIR/doc/guide"
SCENES=""

usage() {
    cat <<EOF
Usage: $(basename "$0") [options]

Makes the annotated screenshots of the documentation in an isolated headless GNOME Shell.

Options:
  -s, --scenes NAMES    Make only the images of these scenes (comma separated), for example
                        "panel-menu,overview"
  -i, --images DIR      Directory for the annotated images (default: doc/guide)
  -h, --help            Show this help

Output of the GNOME Shell session (screenshots, manifest, logs): testing/screenshots/out/session

Exit codes: $EXIT_PASS the images are written, $EXIT_FAIL a check failed or a log shows a problem
            (no images are written), $EXIT_SETUP_ERROR the session did not complete.
EOF
}

while [[ $# -gt 0 ]]; do
    case "$1" in
        -s|--scenes) SCENES="$2"; shift 2 ;;
        -i|--images) IMAGE_DIR="$2"; shift 2 ;;
        -h|--help) usage; exit "$EXIT_PASS" ;;
        *) echo "Unknown option: $1" >&2; usage >&2; exit "$EXIT_SETUP_ERROR" ;;
    esac
done

if ! command -v uv > /dev/null; then
    echo "Missing required command: uv (https://docs.astral.sh/uv/)" >&2
    exit "$EXIT_SETUP_ERROR"
fi

uv run --script "$IMAGE_TOOL" wallpapers "$WALLPAPER_DIR" || exit "$EXIT_SETUP_ERROR"

bash "$E2E_RUNNER" \
    --automation-script "$SCREENSHOTS_DIR/capture.js" \
    --fixtures "$SCREENSHOTS_DIR/fixtures" \
    --wallpaper-dir "$WALLPAPER_DIR" \
    --virtual-monitor "$VIRTUAL_MONITOR" \
    --suites "$SCENES" \
    --output "$SESSION_DIR"
status=$?
if [[ "$status" -ne "$EXIT_PASS" ]]; then
    echo >&2
    echo "The screenshot session failed (exit code $status). No images are written." >&2
    exit "$status"
fi

echo
uv run --script "$IMAGE_TOOL" annotate "$MANIFEST_FILE" "$IMAGE_DIR" || exit "$EXIT_FAIL"
