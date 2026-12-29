#!/bin/sh
# Builds the app for browsers and copies it into the website's public/app.
# Usage: npm run web:publish [path-to-kindred-web]
set -e
cd "$(dirname "$0")/.."
site="${1:-../kindred-web}"
[ -f "$site/vite.config.ts" ] || { echo "Website not found at $site"; exit 1; }
out="$(mktemp -d)"
trap 'rm -rf "$out"' EXIT
WEB_BASE_URL=/app npx expo export -p web --output-dir "$out"
# git and most hosts skip folders called node_modules, so rename it.
mv "$out/assets/node_modules" "$out/assets/vendor"
grep -rl "assets/node_modules" "$out/_expo" | while read -r f; do
  sed 's#assets/node_modules#assets/vendor#g' "$f" > "$f.tmp" && mv "$f.tmp" "$f"
done
rm -f "$out/metadata.json"
mkdir -p "$site/public/app"
rsync -a --delete "$out/" "$site/public/app/"
echo "Web app copied to $site/public/app"
