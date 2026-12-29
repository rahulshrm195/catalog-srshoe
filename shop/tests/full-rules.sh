#!/bin/bash
# Prints the complete rules text for the Firebase console: the catalog rule as published on 12 July 2026, then the shop app's rules.
# The tests run on exactly this text.
cat <<'R'
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /catalog_products/{doc} {
      allow read, write: if true;
    }

R
cat "$(dirname "$0")/../firestore-shop.rules"
printf '  }\n}\n'
