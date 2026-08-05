#!/bin/sh
# Installs the repo's tracked git hooks into .git/hooks.
# Idempotent — safe to run repeatedly. Run after cloning:  npm run hooks:install
set -e

repo_root="$(git rev-parse --show-toplevel)"
src="$repo_root/scripts/hooks/post-commit"
dest_dir="$repo_root/.git/hooks"
dest="$dest_dir/post-commit"

mkdir -p "$dest_dir"
cp "$src" "$dest"
chmod +x "$dest" 2>/dev/null || true

echo "Installed post-commit hook -> .git/hooks/post-commit"
