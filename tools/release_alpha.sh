#!/bin/sh
# Copies the test site to the tester site (alpha/), only if every screen passes before and after.
# Run from anywhere, then commit and push. Testers keep yesterday's copy until you do.
set -e
cd "$(dirname "$0")/.."
python3 tests/smoke.py
rm -rf alpha.new && mkdir alpha.new
cp ./*.html ./*.js ./*.css ./*.json ./manifest.webmanifest alpha.new/
cp -r brand diagrams vendor draw essentials alpha.new/
python3 tests/smoke.py alpha.new
rm -rf alpha && mv alpha.new alpha
echo "Tester site copied to alpha/. Commit and push to publish it."
