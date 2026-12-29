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

## Billing on the counter PC (trial)

1. On the counter PC, log in as the owner → Staff and shop PC → **Start billing on this computer**. Trial bills are numbered TR-1001, TR-1002 and so on, and the receipt says TRIAL. Keep making the real bill in SiBi.
2. On the same page fill in the shop phone and UPI ID, then Save details. With a UPI ID the bill shows a QR code with the exact amount.
3. Let each staff member log in once on this PC with the internet on. After that they can also log in when the internet is down.
4. Set the 80 mm receipt printer as the default printer in Windows. To print without the print window opening each time, make a desktop shortcut to Chrome with this at the end of its Target: `--kiosk-printing https://catalog.srshoe.in/shop/`. Close all Chrome windows before using it. Sticker printing then also goes to the default printer, so use a normal Chrome window for stickers.
5. Don’t clear the browser’s data on this PC while the top of the screen says bills are not sent yet. Those bills are only on this PC until they are sent.
