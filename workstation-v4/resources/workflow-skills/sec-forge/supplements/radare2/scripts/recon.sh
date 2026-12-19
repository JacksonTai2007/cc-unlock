#!/usr/bin/env bash
set -euo pipefail
TARGET="${1:-}"
STRINGS_LIMIT="${2:-40}"
IMPORTS_LIMIT="${3:-80}"
if [[ -z "$TARGET" || ! -f "$TARGET" ]]; then
  echo "Usage: bash recon.sh <target_file> [strings_limit] [imports_limit]" >&2
  exit 1
fi
RABIN2="$(command -v rabin2 || command -v rz-bin || true)"
R2="$(command -v r2 || command -v radare2 || command -v rizin || true)"
if [[ -z "$RABIN2" && -z "$R2" ]]; then
  echo "NOT_RUN: radare2/rizin not found in PATH."
  exit 2
fi
if [[ -n "$RABIN2" ]]; then
  echo "=== [1/4] Binary Info ===" && "$RABIN2" -I "$TARGET"
  echo "=== [2/4] Sections ===" && "$RABIN2" -S "$TARGET"
  echo "=== [3/4] Imports ===" && "$RABIN2" -i "$TARGET" | head -n "$IMPORTS_LIMIT"
  echo "=== [4/4] Strings ===" && "$RABIN2" -zz "$TARGET" | head -n "$STRINGS_LIMIT"
fi
