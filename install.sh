#!/bin/sh
# Install the youtube-unavailable-finder skill into an agent's skills folder:
# copy it there and install its one dependency.
#
# Usage: ./install.sh [<agent_home>/skills]
# <agent_home> is your agent's own folder. Without an argument the script
# uses ~/.claude/skills, the folder of Claude Code, as its example default.
set -eu

SRC="$(cd "$(dirname "$0")" && pwd)/skills/youtube-unavailable-finder"
DEST="${1:-$HOME/.claude/skills}/youtube-unavailable-finder"

for tool in node npm rsync; do
  command -v "$tool" >/dev/null 2>&1 || { echo "$tool is required, and was not found." >&2; exit 1; }
done
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
[ "$NODE_MAJOR" -ge 20 ] || { echo "Node 20 or newer is required; found $(node -v)." >&2; exit 1; }
[ -f "$SRC/SKILL.md" ] || { echo "Skill not found at $SRC." >&2; exit 1; }

# --delete removes files in the installed copy that are no longer part of the
# skill. node_modules is excluded, so it is kept.
mkdir -p "$DEST"
rsync -a --delete --exclude node_modules "$SRC/" "$DEST/"
(cd "$DEST" && npm install --omit=dev --no-audit --no-fund --silent)

echo "Installed to $DEST"
