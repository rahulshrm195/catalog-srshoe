# Shop app: one-time set-up by the owner

Do this at https://console.firebase.google.com, project **sr-shoes**. It takes four steps. The catalog keeps working throughout.

1. **Turn on logins.** Authentication → Sign-in method → Email/Password → switch on → Save.
2. **Make your own login.** Authentication → Users → Add user. Use your email and a strong password (not a PIN). Copy the **User UID** shown in the list.
3. **Make yourself the owner.** Firestore Database → Data → Start collection:
   - Collection ID: `erp_users`
   - Document ID: paste your User UID
   - Fields: `name` (string) your name; `role` (string) `owner`; `active` (boolean) `true`; `staffId` (string) `owner`
4. **Add the locks.** Firestore Database → Rules. Replace everything there with the complete text printed by `shop/tests/full-rules.sh`, then Publish. It holds the catalog rule unchanged plus the shop app's rules. To go back, publish the old text, or pick the older version in the list on the left.

Then open https://catalog.srshoe.in/shop/ and log in. On the shop PC: Staff and shop PC → Approve this computer → Add staff.

## Billing on the counter PC (trial)

1. On the counter PC, log in as the owner → Staff and shop PC → **Start billing on this computer**. Trial bills are numbered TR-1001, TR-1002 and so on, and the receipt says TRIAL. Keep making the real bill in SiBi.
2. On the same page fill in the shop phone and UPI ID, then Save details. With a UPI ID the bill shows a QR code with the exact amount.
3. Let each staff member log in once on this PC with the internet on. After that they can also log in when the internet is down.
4. Set the 80 mm receipt printer as the default printer in Windows. To print without the print window opening each time, make a desktop shortcut to Chrome with this at the end of its Target: `--kiosk-printing https://catalog.srshoe.in/shop/`. Close all Chrome windows before using it. Sticker printing then also goes to the default printer, so use a normal Chrome window for stickers.
5. Don’t clear the browser’s data on this PC while the top of the screen says bills are not sent yet. Those bills are only on this PC until they are sent.

## Cash day, exchanges and udhaar

1. The first time, count the cash in the drawer and open the day. Nothing is compared on that first day. From then on each morning's count is compared with what the last closing left.
2. Billing starts only after the day is opened. Without internet billing goes on, and that cash is counted in the next opening.
3. Exchange or return: press F9, or scan the barcode at the bottom of the old bill. Scan the pair coming back, pick why, then press "Now the new pairs".
4. Close the day under Cash and day closing. All bills must be sent first, so closing needs the internet. If it is down at night, close the next morning.
5. The owner sets each customer's udhaar limit and old balance under Udhaar, and each supplier's old balance under Suppliers, Account.
6. Buy carry bags as a purchase, type Carry bags. Below 50 left, the app says to order more.

## Orders to suppliers

1. Home, Orders to suppliers, New order. Pick the supplier and type the page as in the book: article, sizes (6-10), pairs per size (1, or a set such as 1-2-2-2-1), colours with a comma between them. Enter goes to the next box.
2. Save order gives the number PO-1001 and shows it to the owner at once. Then press Send on WhatsApp.
3. When goods come, open the order and press Goods came. The purchase entry opens with what is still to come; change it to what the supplier's bill says.
4. The order closes by itself when everything has come. If the rest will not come, press Close order and give the reason.

## Shop performance

1. Home, Shop performance, Set the target. Type one figure for the month. The app shares it over the days, with more for Saturday and Sunday (you choose how much more).
2. For a festival or a holiday, tap that day's target in the table below. The other days share the rest.
3. Everything else is worked out from the bills. Nothing is typed. Only bills made in this app are counted, not SiBi bills.
4. Only the owner sees profit. It uses the purchase cost entered in this app. Pairs without a known cost are shown apart and never guessed.
5. The accountant sees sales and targets, but no profit. Other staff do not see this page.

## Trial beside SiBi

1. Make the real bill in SiBi first and take the money once. Then make the same bill in the app and type the SiBi bill number. For a bill that is not in SiBi, tick Practice bill.
2. Trial receipts say TRIAL and are not given to the customer. The app shows no payment code during the trial.
3. Each evening the owner opens Compare with SiBi, types SiBi's figures of the day (net sale at least) and presses Save and compare. Two columns copied from Excel, bill number and amount, show which bill is different.
4. Trial bills change only this app's own stock, cash and udhaar. SiBi, Hisab and the catalog are never written to.

## Security and exceptions (owner only)

1. Home, Security and exceptions. Red means look now, orange means check. Every line is a reason to check, not proof.
2. Mark as reviewed asks for a remark. The line and all remarks stay saved.
3. Cleared bills, removed items, reprints, wrong PINs and approved computers are written down by themselves, also without internet (they are sent later).

## Backup

Staff and shop PC, Download a backup. Do this once a week on the owner's own computer, and keep the file private: it holds customer numbers and purchase costs. Photos are not in it.
If the counter PC breaks: approve the new PC and press Start billing on this computer. It gets its own number series (TRB-1001). Bills still marked "not sent yet" on the broken PC exist only there, so compare its printed receipts with the Bills list.
