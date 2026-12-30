# Shop app: one-time set-up by the owner

Do this at https://console.firebase.google.com, project **sr-shoes**. It takes four steps. The catalog keeps working throughout.

1. **Turn on logins.** Authentication → Sign-in method → Email/Password → switch on → Save.
2. **Make your own login.** Authentication → Users → Add user. Use your email and a strong password (not a PIN). Copy the **User UID** shown in the list.
3. **Make yourself the owner.** Firestore Database → Data → Start collection:
   - Collection ID: `erp_users`
   - Document ID: paste your User UID
   - Fields: `name` (string) your name; `role` (string) `owner`; `active` (boolean) `true`; `staffId` (string) `owner`
4. **Add the locks.** Firestore Database → Rules. Replace everything there with the complete text printed by `shop/tests/full-rules.sh`, then Publish. It holds the catalog rule plus the shop app's rules. To go back, publish the old text, or pick the older version in the list on the left.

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

## Goods received (the old GRN app, now inside Purchases)

1. Purchases, New purchase. Pick the supplier, or press Add a new supplier. Staff can type name, mobile and GSTIN; bank details stay with the owner.
2. Open the boxes, count all pairs twice and type both counts. They must be the same, and equal to what is typed under Articles.
3. Type the articles in the grid, then the bill total and payment.
4. Check the bill line by line and mark the six quality checks. A problem needs a note: what is wrong and on which shoes.
5. Send for box count. Another person counts, then Save and add stock.
6. On the saved purchase: Send on WhatsApp, Print GRN (A4, no purchase prices, for typing the same goods into SiBi) and Print stickers.

## Shop performance

1. Home, Shop performance, Set the target. Type one figure for the month. The app shares it over the days, with more for Saturday and Sunday (you choose how much more).
2. For a festival or a holiday, tap that day's target in the table below. The other days share the rest.
3. Everything else is worked out from the bills. Nothing is typed. Only bills made in this app are counted, not SiBi bills.
4. Only the owner sees profit. It uses the purchase cost entered in this app. Pairs without a known cost are shown apart and never guessed.
5. The accountant sees sales and targets, but no profit. Other staff do not see this page.

## Trial beside SiBi

1. Make the real bill in SiBi first and take the money once. Then make the same bill in the app and type the SiBi bill number. For learning, tick **Practice bill**: it gets no bill number and changes no stock, cash, udhaar or report. Practice bills have their own list under Bills.
2. Trial receipts say TRIAL and are not given to the customer. The app shows no payment code during the trial.
3. Each evening the owner opens Compare with SiBi, types SiBi's figures of the day and presses Save and compare. Two columns copied from Excel, bill number and amount, show which bill is different. Nothing is rounded: one paisa is a difference.
   - **Pending verification**: nothing typed yet. **Partially verified**: what was typed fits, but some figures are missing. **Totals matched**: bills, net sale, discount, cash, UPI and card (and udhaar and returns, if any) all fit. **Fully reconciled**: that, and every bill one by one, and the day is closed. **Difference found**: something does not fit.
   - The same SiBi number on two counters: the first bill to reach the database counts. The other is kept, marked **Not counted**, and shown to the owner in red. If it was another sale, make it again with the right number.
4. Trial bills change only this app's own stock, cash and udhaar. SiBi, Hisab and the catalog are never written to.

## Security and exceptions (owner only)

1. Home, Security and exceptions. Red means look now, orange means check. Every line is a reason to check, not proof.
2. Mark as reviewed asks for a remark. The line and all remarks stay saved.
3. Cleared bills, removed items, reprints, wrong PINs and approved computers are written down by themselves, also without internet (they are sent later).

## Logins (owner only)
**Home → Logins** shows every login: who, when, on which computer or phone, and wrong PINs. The same staff member coming back within 30 minutes on the same computer is counted once; the owner's login is counted every time. If the owner's login was used on the shop PC or on another phone, the owner's home page says so. The record is made by the app itself and there is no message to the phone: the owner must open the app to see it. **Change my password** is on the same page.

## Opening the day comes first
On the counter PC staff come straight to **Open the day** after logging in, when today is not open yet. Billing stays shut until the cash is counted.

## Customers from SiBi (owner only)
**Home → Customers from SiBi**: paste the customer list with points, then a sales report for a long time. The result is shown before saving. Pasting a newer list replaces the points and adds no bill twice; udhaar is never touched. While billing, the mobile number (or 3 letters of the name) shows points, past bills with date, value and discount. The points are printed on the bill with their date. SiBi keeps the real points: this app does not add or use them yet.

## Who may do what

Staff and shop PC, Change, has two ticks for each person: **May make bills** and **May update the customer catalog**.
Owner, manager and counter staff may make bills unless switched off. Purchase staff only when ticked. Stock counting staff and the accountant never.

## New locks (rules of version 0.9.0, publish only after the owner agrees)

They let only a permitted login change the customer catalog, and let the database itself refuse bills by staff without the billing tick and a SiBi number used twice. Customers see no change.

1. First check the two ticks for every person. Whoever does the daily stock import needs **May update the customer catalog**.
2. Firebase console → Firestore Database → Rules. Replace everything with the text printed by `shop/tests/full-rules.sh`, then Publish.
3. Open the catalog's Admin page. After the PIN it now asks for a user ID and PIN of the shop app. Do one stock import to check.
4. To go back, pick the older version in the list on the left of the Rules page. The app works with both.

## Old stock from SiBi (owner only)

Home, Old stock from SiBi. Paste the stock list from Excel, check the columns, press Check. Nothing is saved before the last button. Codes also bought in this app are left out and listed, so nothing is added twice. It can be repeated with a newer file: the stock is set, never added, and pairs sold in the app after the file was made are taken off.

## Backup and getting it back

1. Staff and shop PC, Download a backup, once a week on the owner's own computer. Tick **Full backup** to add photos and the customer catalog. Keep the file private: it holds customer numbers and purchase costs. PINs are not in it.
2. Bills not sent yet are only on the counter PC. If the internet is down for long: Bills, **Save unsent bills to a file**, and copy it to a pen drive. The owner can send that file from any computer: Staff and shop PC, Send bills from a file. Sending twice is harmless.
3. If the counter PC breaks: approve the new PC and press Start billing on this computer. It gets its own number series (TRB-1001). Send the saved file before switching off the old PC in the app.
4. `shop/tools/restore.js` puts a backup into a test copy on a computer and refuses to touch the real database. After a real loss, ask for help first; login accounts live in Firebase Authentication, so staff may need new PINs.

## First day in the shop: checklist

| # | What | Done when |
|---|---|---|
| 1 | **Product import**: SiBi stock list with barcodes, pasted under Old stock from SiBi | The rows left out have been read and explained |
| 2 | **Opening inventory**: import while the shop is closed | Pairs equal SiBi's total; 20 boxes from different racks scan with the right name, size and price |
| 3 | **Staff permissions**: two ticks for every person | Each person logs in once on the shop PC with the internet on |
| 4 | **Barcode scanner**: scan 5 old and 5 new stickers | Each adds one line, and the scanner presses Enter by itself |
| 5 | **Receipt printer**: 80 mm, default in Windows | A practice bill prints whole and cuts |
| 6 | **Opening cash**: count the drawer, Open the day | The count is written down by two people |
| 7 | **Trial billing**: 3 practice bills each, then real sales in SiBi first and the app second | Every trial bill has its SiBi number; practice bills are only in their own list |
| 8 | **Daily SiBi reconciliation**: close the day, then Compare with SiBi | The day says Fully reconciled, or each difference has a reason |
| 9 | **Owner security review**: Security and exceptions, every evening | No red line without a remark |
| 10 | **Backup and recovery**: full backup on the owner's computer | The file is there. Pull the network cable, make one trial bill, plug it in: the bill arrives once |

SiBi stays the official billing until ten days in a row are Fully reconciled and the owner says so.

## Receive goods (0.12.0)

The shop's GRN as five guided steps, for any staff login. Home → Store work → **Receive goods** → New delivery.

1. **Open and count** (any staff): supplier, bill number, pairs on the bill, cartons, two counts. Goes on only when both counts are the same.
2. **Check the bill** (purchase staff): the ten-step check, bill right or what is wrong, photo of the bill, compared with our order.
3. **Record the stock** (any staff): article, MRP from the box, colours, sizes, pairs. Must add up to the count.
4. **Check the quality** (any staff): six checks.
5. **Sign off** (any staff): summary, WhatsApp, print.

- Steps 2, 3 and 4 can be done in any order after step 1. Every step keeps who did it and when. Everything saves by itself; another person can go on.
- After the sign-off purchase staff press **Add the rates**. It becomes a normal purchase entry with everything else filled in, and stock changes only when that is saved.
- Purchase rates are never kept in a delivery. The bill photo shows rates, so only purchase staff take and see it.
- When another person recorded the stock, no extra box count is needed. When the same person recorded it and adds the rates, somebody else counts, as before.
- The owner sees a box on the home page when a signed-off delivery has a problem.
- Needs the area `erp_receipts` in the Firebase rules. Until those are published the screen says so, and Purchases → New purchase (quick entry) works as before.
- Data: `erp_receipts/{id}`; the purchase gets the same id. `status` is open, done, saved. Every save is the next `v`.
