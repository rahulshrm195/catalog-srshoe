#!/bin/bash
# Prints the complete rules text for the Firebase console: the catalog rule, then the shop app's rules. The tests run on exactly this text.
# What is published today is in published.rules. The two differ until the owner has published the new text.
cat <<'R'
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /catalog_products/{doc} {
      allow read: if true;             // customers
      allow write: if erpCatalog();    // only a shop login that may update the catalog
    }

R
cat "$(dirname "$0")/../firestore-shop.rules"
printf '  }\n}\n'
