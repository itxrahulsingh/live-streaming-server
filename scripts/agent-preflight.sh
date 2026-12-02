#!/usr/bin/env bash
set -u

check() {
  local name="$1"
  shift
  if command -v "$1" >/dev/null 2>&1; then
    printf '[OK] %s: ' "$name"
    "$@" --version 2>/dev/null | head -n 1 || true
  else
    printf '[MISSING] %s\n' "$name"
  fi
}

check "Git" git
check "Node.js" node
check "npm" npm
check "Docker" docker
check "Flutter" flutter

echo
echo "This check only reports installed tools. It does not install packages or change the host."
