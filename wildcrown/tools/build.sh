#!/bin/sh
# Bundles src/ into app.js. Needs esbuild and three@0.170 on NODE_PATH. After a rules change, bump VERSION in src/net.js and ?v= in index.html.
cd "$(dirname "$0")/.." && esbuild src/main.js --bundle --minify --format=esm --target=es2021 --legal-comments=none --outfile=app.js && esbuild src/learn.js --bundle --minify --format=esm --target=es2021 --outfile=learn.js
