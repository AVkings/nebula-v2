#!/usr/bin/env bash
# Usage: bash publish.sh [new-repo-name]   (needs GitHub CLI: gh auth login)
set -euo pipefail
NAME="${1:-nebula-player}"
cd "$(dirname "$0")"
USER_NAME=$(gh api user -q .login)
git add -A
git diff --cached --quiet || git commit -m "Fix mobile track list, add song-mood lyric looks"
git branch -M main
gh repo create "$NAME" --public
gh api -X POST "repos/$USER_NAME/$NAME/pages" -f build_type=workflow >/dev/null
git remote add origin "https://github.com/$USER_NAME/$NAME.git"
gh auth setup-git
git push -u origin main
echo "Pushed. Watch the build: https://github.com/$USER_NAME/$NAME/actions"
echo "Site (after the build): https://$USER_NAME.github.io/$NAME/"
