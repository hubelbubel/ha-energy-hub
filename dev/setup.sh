#!/usr/bin/env bash
# Richtet die Entwicklungsumgebung ein (.venv mit pytest und Playwright). Läuft beim Start
# jeder Claude-Code-Sitzung (.claude/settings.json) und ist schnell, wenn alles schon da ist.
set -euo pipefail
cd "$(dirname "$0")/.."
VENV=.venv

if ! command -v uv >/dev/null 2>&1; then
  pip install -q uv --break-system-packages >/dev/null 2>&1 || pip install -q uv
fi
if [ ! -x "$VENV/bin/python" ] || [ requirements_dev.lock -nt "$VENV/.fertig" ]; then
  echo "Richte .venv ein …"
  uv venv -q --allow-existing -p 3.13 "$VENV"
  uv pip install -q -p "$VENV" -r requirements_dev.lock
  touch "$VENV/.fertig"
fi
if ! command -v google-chrome >/dev/null 2>&1 && ! command -v chromium >/dev/null 2>&1; then
  "$VENV/bin/playwright" install chromium >/dev/null 2>&1 || echo "Hinweis: kein Browser für Screenshots"
fi
if [ -n "${CLAUDE_ENV_FILE:-}" ]; then
  echo "source \"$PWD/$VENV/bin/activate\"" >> "$CLAUDE_ENV_FILE"
fi
echo "Umgebung bereit (pytest, Playwright, node $(node --version 2>/dev/null || echo fehlt))"
