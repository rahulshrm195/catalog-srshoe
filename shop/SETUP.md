# Shop app: one-time set-up by the owner

Do this at https://console.firebase.google.com, project **sr-shoes**. It takes four steps. The catalog keeps working throughout.

1. **Turn on logins.** Authentication → Sign-in method → Email/Password → switch on → Save.
2. **Make your own login.** Authentication → Users → Add user. Use your email and a strong password (not a PIN). Copy the **User UID** shown in the list.
3. **Make yourself the owner.** Firestore Database → Data → Start collection:
   - Collection ID: `erp_users`
   - Document ID: paste your User UID
   - Fields: `name` (string) your name; `role` (string) `owner`; `active` (boolean) `true`; `staffId` (string) `owner`
4. **Add the locks.** Firestore Database → Rules. Keep everything already there. Paste the whole of `firestore-shop.rules` just above the last two closing brackets `}` `}`, then Publish.

Then open https://catalog.srshoe.in/shop/ and log in. On the shop PC: Staff and shop PC → Approve this computer → Add staff.
