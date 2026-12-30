#!/bin/bash
# Tests the shop app on a local copy of the database. Never touches the real one. Needs Node, Java and Playwright.
# Purchases and billing run side by side, each on its own local database.
set -e; here=$(cd "$(dirname "$0")" && pwd); export SHOP_DIR="$here/.."; work=$(mktemp -d); cp "$here"/{ui.js,bill-ui.js,order-ui.js,receive-ui.js,rules.js,bill-rules.js,firebase.json} "$work"; cd "$work"
"$here/full-rules.sh" > test.rules
node "$here/core.js"; node "$here/billcore.js"; node "$here/ordercore.js"; node "$here/perfcore.js"; node "$here/watchcore.js"; node "$here/oldcore.js"; node "$here/custcore.js"; node "$here/rcvcore.js"
# SHOP_TEST_MODULES: a folder with these tools from an earlier run, to save the download
if [ -d "$SHOP_TEST_MODULES" ]; then ln -s "$SHOP_TEST_MODULES" node_modules; else npm init -y >/dev/null; npm i --no-audit --no-fund firebase-tools@13 firebase@10.12.2 @firebase/rules-unit-testing@3; fi
mkdir two; cp test.rules two/; sed 's/9099/9199/;s/8080/8180/;s/"ui":/"hub":{"port":4410},"logging":{"port":4510},"ui":/' firebase.json > two/firebase.json; ln -s ../node_modules two/node_modules; mv bill-ui.js bill-rules.js two/
# the billing screens once more on the rules that are published today: the app must work before and after the new ones
mkdir four; cp "$here/published.rules" four/test.rules; cp two/bill-ui.js four/; sed 's/9099/9399/;s/8080/8380/;s/"ui":/"hub":{"port":4430},"logging":{"port":4530},"ui":/' firebase.json > four/firebase.json; ln -s ../node_modules four/node_modules
mkdir three; cp test.rules three/; sed 's/9099/9299/;s/8080/8280/;s/"ui":/"hub":{"port":4420},"logging":{"port":4520},"ui":/' firebase.json > three/firebase.json; ln -s ../node_modules three/node_modules; mv order-ui.js receive-ui.js three/
python3 -m http.server 5000 --bind 127.0.0.1 --directory "$here/../.." >/dev/null 2>&1 & web=$!; trap "kill $web" EXIT
(cd two; npx firebase emulators:exec --project sr-shoes "node bill-rules.js & r=\$!; node bill-ui.js; u=\$?; wait \$r && exit \$u") & two=$!
(cd three; npx firebase emulators:exec --project sr-shoes "node order-ui.js && node receive-ui.js") & three=$!
(cd four; RULES=published OFF=300 npx firebase emulators:exec --project sr-shoes "node bill-ui.js") & four=$!
npx firebase emulators:exec --project sr-shoes "node '$here/catalog.js' & c=\$!; node rules.js & r=\$!; node ui.js; u=\$?; wait \$c || u=1; wait \$r || u=1; exit \$u" || bad=1 # always waits, so nothing of this run is left behind
wait $two || bad=1; wait $three || bad=1; wait $four || bad=1; exit ${bad:-0}
