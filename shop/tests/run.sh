#!/bin/bash
# Tests the shop app on a local copy of the database. Never touches the real one. Needs Node, Java and Playwright.
set -e; here=$(cd "$(dirname "$0")" && pwd); work=$(mktemp -d); cp "$here"/{ui.js,rules.js,firebase.json} "$work"; cd "$work"
{ echo "rules_version = '2'; service cloud.firestore { match /databases/{database}/documents { match /catalog_products/{id} { allow read, write: if true; }"; cat "$here/../firestore-shop.rules"; echo "}}"; } > test.rules
node "$here/core.js"
npm init -y >/dev/null; npm i --no-audit --no-fund firebase-tools@13 firebase@10.12.2 @firebase/rules-unit-testing@3
python3 -m http.server 5000 --bind 127.0.0.1 --directory "$here/../.." >/dev/null 2>&1 & trap "kill $!" EXIT
npx firebase emulators:exec --project sr-shoes "node '$here/catalog.js' & c=\$!; node rules.js & r=\$!; node ui.js && wait \$c && wait \$r"
