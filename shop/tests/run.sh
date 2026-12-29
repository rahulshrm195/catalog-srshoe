#!/bin/bash
# Tests the shop app on a local copy of the database. Never touches the real one. Needs Node, Java and Playwright.
# Purchases and billing run side by side, each on its own local database.
set -e; here=$(cd "$(dirname "$0")" && pwd); work=$(mktemp -d); cp "$here"/{ui.js,bill-ui.js,order-ui.js,rules.js,bill-rules.js,firebase.json} "$work"; cd "$work"
{ echo "rules_version = '2'; service cloud.firestore { match /databases/{database}/documents { match /catalog_products/{id} { allow read, write: if true; }"; cat "$here/../firestore-shop.rules"; echo "}}"; } > test.rules
node "$here/core.js"; node "$here/billcore.js"; node "$here/ordercore.js"; node "$here/perfcore.js"
# SHOP_TEST_MODULES: a folder with these tools from an earlier run, to save the download
if [ -d "$SHOP_TEST_MODULES" ]; then ln -s "$SHOP_TEST_MODULES" node_modules; else npm init -y >/dev/null; npm i --no-audit --no-fund firebase-tools@13 firebase@10.12.2 @firebase/rules-unit-testing@3; fi
mkdir two; cp test.rules two/; sed 's/9099/9199/;s/8080/8180/;s/"ui":/"hub":{"port":4410},"logging":{"port":4510},"ui":/' firebase.json > two/firebase.json; ln -s ../node_modules two/node_modules; mv bill-ui.js bill-rules.js two/
mkdir three; cp test.rules three/; sed 's/9099/9299/;s/8080/8280/;s/"ui":/"hub":{"port":4420},"logging":{"port":4520},"ui":/' firebase.json > three/firebase.json; ln -s ../node_modules three/node_modules; mv order-ui.js three/
python3 -m http.server 5000 --bind 127.0.0.1 --directory "$here/../.." >/dev/null 2>&1 & web=$!; trap "kill $web" EXIT
(cd two; npx firebase emulators:exec --project sr-shoes "node bill-rules.js & r=\$!; node bill-ui.js && wait \$r") & two=$!
(cd three; npx firebase emulators:exec --project sr-shoes "node order-ui.js") & three=$!
npx firebase emulators:exec --project sr-shoes "node '$here/catalog.js' & c=\$!; node rules.js & r=\$!; node ui.js && wait \$c && wait \$r"
wait $two; wait $three
