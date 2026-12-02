# Wedding Guest Manager

A web app for Pakistani wedding guest lists: weddings, events (Mehndi, Barat, Walima…), guests, WhatsApp and printed-card invitations, and RSVP confirmations. It runs on an iPad (Safari, added to the Home Screen) and a laptop (Chrome).

Every record is kept in **your own Google Sheet**, so:

- the iPad and the laptop always see the same records, with no backup files to move around;
- you can open the sheet and read every record directly;
- the **Sent_Log** tab keeps a permanent record of every invitation sent: who, which events, when, how, and from which device.

The app keeps a copy on each device, so it opens and works without internet. Changes wait on the device and go to the sheet when the connection is back.

> **What is where.** The app's code is in this public GitHub repository. Your guest data never goes into the repository. It lives in your Google Sheet and on your devices. The web app URL and the passcode are typed into each device and stay there.

---

## Contents

1. [What you need](#what-you-need)
2. [Set up the Google Sheet](#1-create-the-google-sheet) (steps 1–5, about 15 minutes, once)
3. [Publish the app on GitHub Pages](#6-publish-the-app-on-github-pages) (step 6, once)
4. [Connect the laptop and the iPad](#7-connect-the-laptop) (steps 7–8), and [sharing with other people](#sharing-with-other-people)
5. [Import your records from the old app](#9-import-your-records-from-the-old-app) (step 9)
6. [Using the app day to day](#using-the-app-day-to-day)
7. [Reading and editing the sheet](#reading-and-editing-the-sheet)
8. [Updating the script later](#updating-the-script-later)
9. [Troubleshooting](#troubleshooting)
10. [Check it on your real devices](#check-it-on-your-real-devices-10-minutes)
11. [For developers](#for-developers)

---

## What you need

- A Google account (the sheet, the script and the images folder all live in it).
- The laptop with Chrome, for setup.
- The iPad with Safari.

---

## 1. Create the Google Sheet

1. On the laptop, open Chrome and go to **sheets.new**. A blank spreadsheet opens.
2. Click **Untitled spreadsheet** at the top left and name it, for example, `Wedding Guest Manager`.

Leave the sheet empty: the setup step creates all the tabs.

## 2. Add the script

1. In the sheet, open the menu **Extensions › Apps Script**. A new tab opens with a file called `Code.gs`.
2. In another tab, open this repository on GitHub, then open the file **apps-script/Code.gs**.
3. Click the **Copy raw file** button (two overlapping squares, top right of the file view).
4. Back in the Apps Script tab, click inside the code area, select everything (**Ctrl+A** on Windows, **Cmd+A** on a Mac), and paste (**Ctrl+V** / **Cmd+V**) so the copied code replaces what was there.
5. Click the **Save** icon (a floppy disk), or press **Ctrl+S** / **Cmd+S**.
6. At the top left, click **Untitled project** and name it `Wedding Guest Manager`.

## 3. Run the setup

1. In the Apps Script tab, find the function menu next to **Run** and **Debug** in the toolbar. Choose **setup**.
2. Click **Run**.
3. Google asks for permission the first time:
   - Click **Review permissions** and choose your Google account.
   - You will see **"Google hasn't verified this app"**. This is normal for a script you made yourself. Click **Advanced**, then **Go to Wedding Guest Manager (unsafe)**.
   - Google lists what the script may do: edit this spreadsheet, and see and create files in your Google Drive. The script only uses one Drive folder ("Wedding Guest Manager images") for the invitation card and couple photos, and it **never deletes or moves** any Drive file. Click **Allow**.
4. At the bottom of the screen, the **Execution log** shows `Setup complete…`.
5. Go back to the sheet tab. You now have the tabs **Weddings, Events, Guests, Invitations, Sent_Log** and **Deleted**, each with a frozen header row.

Setup is safe to run again at any time (for example, after deleting a column by mistake). It only adds what is missing and never removes anything.

## 4. Set the passcode

The passcode stops anyone else from reading your guest list, even if they get hold of the web app address.

1. In the sheet tab, **reload the page**. A new menu, **Wedding app**, appears to the right of **Help** (it can take a few seconds).
2. Choose **Wedding app › Set or change passcode**.
3. Type a passcode of at least 8 characters. A short phrase is easiest, for example `mehndi lights 2026`. Click **OK**.

You'll type this passcode once on each device. After 10 wrong attempts in 10 minutes, the script refuses all requests for 15 minutes.

*(Alternative: in Apps Script, open **Project Settings** (gear icon) › **Script Properties** › **Add script property**, with the name `PASSCODE` and your passcode as the value.)*

## 5. Deploy the script as a web app

1. In the Apps Script tab, click **Deploy › New deployment**.
2. Click the gear icon next to **Select type** and choose **Web app**.
3. Fill in:
   - **Description:** `Wedding Guest Manager`
   - **Execute as:** **Me**
   - **Who has access:** **Anyone**
4. Click **Deploy**. If Google asks for permission again, allow it as in step 3.
5. Copy the **Web app URL**. It starts with `https://script.google.com/macros/s/` and ends with `/exec`. Keep it somewhere private (a note on your phone is fine). You need it in steps 7 and 8.

**Why "Anyone"?** The app on the iPad and laptop reaches the script without a Google sign-in. "Anyone" means anyone can *reach* the address, but the script answers with nothing except "wrong passcode" unless the right passcode is sent. Opening the address in a browser only shows "The Wedding Guest Manager script is running".

## 6. Publish the app on GitHub Pages

Do this on the laptop, in Chrome, signed in to GitHub.

1. Open this repository on github.com.
2. Click **Settings** (top bar of the repository), then **Pages** in the left-hand list.
3. Under **Build and deployment**, set **Source** to **Deploy from a branch**.
4. Under **Branch**, choose **main** and **/ (root)**, then click **Save**.
5. Wait one or two minutes and reload the page. GitHub shows **"Your site is live at https://umairzia.github.io/wedding-guest-manager/"**.

That address is the app. GitHub Pages publishes the **main** branch, so the new app appears there once the pull request for this rebuild is merged. To try it **before** merging, choose the branch **rebuild-sheets** in step 4 instead, then switch it back to **main** after merging.

## 7. Connect the laptop

1. Open **https://umairzia.github.io/wedding-guest-manager/** in Chrome.
2. In **Setup link**, paste the **Web app URL** from step 5. Type the **passcode**, and for the name type **Laptop**. Click **Connect**.
3. The status at the top right should say **Synced**.

To install it like an app on the laptop (optional): in Chrome's address bar, click the install icon (a screen with a down arrow), then **Install**.

**The setup link.** Once one device is connected, the easiest way to connect any other device, or another person, is the setup link. In the app, go to **Settings › This device › Setup link for another device**. It's the app's address with your connection added to the end (`…/wedding-guest-manager/#setup=…`). Whoever opens it only has to type the passcode and their name. Send the passcode separately, for example by WhatsApp or phone. The part after `#` stays on the device; browsers don't send it to GitHub.

## 8. Add the app to the iPad Home Screen and connect

1. On the iPad, open the **setup link** in **Safari**. The easiest way is to email or message it to yourself and tap it on the iPad.
2. Tap the **Share** button (square with an arrow), then **Add to Home Screen**, then **Add**.
3. Close Safari and open **Shaadi Guests** from the Home Screen.
4. Type the passcode, and for the name type **iPad**. Tap **Connect**.

**Important:** connect from the Home Screen app, not from a Safari tab. On the iPad and iPhone, the Home Screen app keeps its own storage, separate from Safari's. The app shows this reminder when it's opened in Safari.

On an **Android** phone: open the setup link in Chrome, connect, then tap **⋮ › Add to Home screen** (or **Install app**). The Home Screen icon shares Chrome's storage, so it is already connected.

## Sharing with other people

1. In the Google Sheet, click **Share**, add their Google account, and choose **Editor**. Editors can read and correct records directly in the sheet; the app picks up their changes at the next sync.
2. Send them the setup link (step 7), and the passcode separately.
3. Ask them to leave the **Wedding app** menu in the sheet alone. It is only for setting up the sheet and the passcode. (If an editor does run **Set up or repair the sheet**, it only adds missing tabs or columns. It keeps your images folder.)

## 9. Import your records from the old app

Do this **once**, from the device that has your newest records in the old app.

1. In the **old** app, go to **Settings › Backup**. Either tap **Save backup file** (on the iPad, save it to Files), or tap **Copy backup text**.
2. In the **new** app, go to **Settings › Import from old app** (on a brand-new sheet it is also on the welcome screen).
3. Tap **Choose backup file**, or paste the copied text into the box and tap **Check pasted text**.
4. Read the **dry run**. Nothing has been written yet. It shows, for each wedding, how many events, guests, invitations, confirmations, sent flags and images it will create, plus anything worth checking (for example, guests invited to no event, or WhatsApp guests without a phone number).
5. Tap **Import to the sheet**. Keep the page open until "Import finished" appears.

What the import does:

- Each old guest becomes one row in **Guests**, plus one row in **Invitations** per event they were invited to. Old "confirmed" ticks become **RSVP = Confirmed**.
- The old app had a single "sent" tick per guest. Each ticked guest becomes **one Sent_Log row** with the action **"Imported (date unknown)"** and a blank timestamp, because the old app never recorded when invitations were sent. All of that guest's invitations are marked **Sent = Yes**.
- The invitation card and couple photos are saved to the Drive folder.
- If you import the same backup twice, the dry run shows **"Already in the sheet"** and skips that wedding. You can choose **"Import as a separate copy"** if you really want a duplicate.
- If your iPad and laptop each had a different version of the same wedding in the old app, import only the newer one. The app does not try to merge two versions.

---

## Using the app day to day

Everything works as in the old app (Dashboard, Guests, Invitations, Invite list, Confirmed and Settings), with these additions.

### The sync status (top right)

| Status | Meaning |
|---|---|
| **Synced** | The device and the sheet match. |
| **Syncing…** | Sending your changes, or syncing because you pressed **Sync now**. (Every minute, and whenever you come back to the app, it also checks the sheet for changes made elsewhere. Those checks run quietly, so the status stays **Synced**.) |
| **3 changes waiting** | Saved on this device; they reach the sheet within a few seconds. |
| **Offline · 3 changes waiting** | No internet. Your changes are safe on this device and go to the sheet when you are back online. |
| **Sync problem – tap for details** | Something needs attention, for example a changed passcode. Tap the status for the reason. |

**Sync now** (or **Cmd+S** / **Ctrl+S** on the laptop) syncs straight away. **Exit** syncs, then tells you whether everything reached the sheet. The app also syncs every minute while it's on screen, and whenever you come back to it.

### Sending invitations and "Mark as sent?"

- **WhatsApp message** opens WhatsApp with the same "Assalam-o-Alaikum…" message as before.
- **Send with image** opens the iPad share sheet with the invitation card; pick WhatsApp. If that isn't possible (for example, on the laptop), WhatsApp opens with the message and you attach the image yourself, as before.
- The app can't see whether you actually pressed Send in WhatsApp, so it asks **"Mark as sent?"** Tap **Yes, mark as sent** if you sent it, or **Not sent** if you didn't.
- Before sending, if any of those events was already sent to that guest, the app warns, for example: **"Already sent on 12-Nov-2026 by WhatsApp text. Send again?"**
- For printed cards, tick **Card sent**. Unticking it adds an **"Unmarked"** row to Sent_Log; nothing in the log is ever deleted.

### Sent status is per event

Each guest has a separate sent status **for each event**. If you add Walima to a guest who was already invited to Mehndi, Walima shows as **not sent**.

- The **event filter** on the Invitations tab decides what goes into the WhatsApp message and the printed labels. With **All events**, the message lists all of the guest's events. If you choose **Walima**, the message is about Walima only, which is how you send a follow-up for an event added later.
- **Partly sent** means some of a guest's events have been sent and some have not. It shows as ◐ in the lists.
- **Dashboard › Invitations sent** counts guests whose invitations have **all** been sent, out of guests invited to at least one event. Underneath, it shows how many are partly sent.
- **Invite list › Invitation status**: with one event chosen, it uses that event's status. With **All events**, **Sent** means every invitation for that guest has gone, and **Not sent** means at least one is still to send (partly sent guests included).

### Sent records and guest history

The **Sent records** tab reads Sent_Log. You can filter by wedding (or all weddings), event, channel (WhatsApp text, WhatsApp with image, WhatsApp, Printed card), date range and name or phone. It shows the counts, **Print**, and **Export CSV** (opens in Excel or Google Sheets).

**Guest history** (the second button on that tab, or the **History** button on any guest) searches one person across all weddings. Phone numbers match on their last 10 digits, so `0300…`, `+92 300…` and `0092 300…` are treated as the same person.

### Two devices at once

You can use the iPad and laptop at the same time.

- Changes to different guests, different details of the same guest, or different events are all kept.
- If the **same detail** (say, one guest's phone number) is changed on both devices, or in the sheet, before they sync, the app does not silently pick one. A **"Needs your decision"** card shows both values, with **Keep sheet** and **Use mine** buttons.
- If one device deletes a guest while the other edits that guest, the delete wins and the other device shows a note.

### Settings: this device

- **Device name** is what appears in the sheet's "Updated by" and "Device" columns.
- **Appearance** chooses light, dark, or the same as the device.
- **Download a copy** saves every wedding, guest and sent record as a file on the device, as an extra safety copy. Images are not included; they stay in Drive. The import screen can read this file too.
- **Disconnect this device** removes the app's copy from this device only. The sheet is not changed.

---

## Reading and editing the sheet

| Tab | One row per | Notes |
|---|---|---|
| **Weddings** | wedding | Bride, groom, wedding date, WhatsApp country code, image file IDs (the images are in the Drive folder "Wedding Guest Manager images"). |
| **Events** | event | Name, date, venue, and **Order** (the order events are listed in the app). |
| **Guests** | guest (or family) | Name, members, phone, address, send by. |
| **Invitations** | guest per event | RSVP (Invited/Confirmed), Sent (Yes/No), last sent, channel. |
| **Sent_Log** | send | Never edited or deleted by the app. Untick = an extra "Unmarked" row. |
| **Deleted** | deleted record | A full copy of anything deleted in the app, in case you need it back. |

- The **Wedding**, **Guest name** and **Event** columns next to the IDs are readable copies, which the app keeps up to date. To rename something, change it in its own tab (for example, rename a guest in **Guests**); the copies follow at the next sync.
- **You can fix things directly in the sheet.** For example, correct a phone number in **Guests** and the app shows it after the next sync (press **Sync now**). Dropdowns keep **Send by**, **RSVP** and **Sent** to valid values.
- You can add your own columns (for example, **Notes**). The app finds columns by their header name and leaves yours alone. Please don't rename the existing headers.
- You can type a new guest straight into **Guests** (fill in Wedding ID, Name and Members); the app gives it a Guest ID at the next sync.
- Header rows are protected with a warning, so you are asked before changing them by accident.
- Mark invitations as sent in the app rather than typing **Yes** in the sheet. The app also adds the Sent_Log record; typing in the sheet doesn't.
- **File › Version history** in Google Sheets lets you see or restore earlier versions of the whole sheet.
- Please don't edit or delete rows in **Sent_Log**; it is your history.

---

## Updating the script later

If a future version of the app needs a newer `Code.gs`, the app says so in the sync status. To update:

1. Paste the new `Code.gs` over the old one in Apps Script (as in step 2) and save.
2. Click **Deploy › Manage deployments**, select your web app, click the **pencil** (Edit) icon, set **Version** to **New version**, and click **Deploy**.

The web app URL stays the same, so the devices need no changes.

**Changing the passcode:** in the sheet, choose **Wedding app › Set or change passcode**. Then, on each device, enter it in **Settings › This device › New passcode**.

---

## Troubleshooting

| You see | What to do |
|---|---|
| "This web app URL didn't answer like the Wedding Guest Manager script" | The URL must end with `/exec`, and the deployment's **Who has access** must be **Anyone** (step 5). |
| "That passcode is not right" | Check the passcode (it is case-sensitive). If it was changed, enter the new one in **Settings › This device**. |
| "Too many wrong passcodes" | Wait 15 minutes. |
| "No passcode has been set yet" | Do step 4. |
| "The … tab is missing" or "Column … is missing" | In the sheet, choose **Wedding app › Set up or repair the sheet**. |
| Changes stay "waiting" | Check the internet connection, then tap the status for details. |
| A photo shows its initial instead of the picture | It's still loading, or the image was removed from the Drive folder. Upload it again in Settings. |
| The iPad lost its connection settings | Connect again from the Home Screen app (step 8). Your records are safe in the sheet. |

---

## Check it on your real devices (10 minutes)

These checks need real Google and a real iPad, which the automated tests can't reach.

1. Laptop: connect (step 7). The status says **Synced**. The sheet tab shows "Updated by Laptop" after you add a test guest.
2. iPad: connect from the Home Screen app (step 8). The test guest appears.
3. iPad: set a photo and an invitation image in Settings. Check they appear on the laptop after **Sync now**, and in Drive in the folder "Wedding Guest Manager images".
4. iPad: on **Invitations**, tap **Send with image** for the test guest (use your own number). The share sheet should show the card; choose WhatsApp. Come back and answer **Yes, mark as sent**. Check the new row in **Sent_Log**.
5. Tap **WhatsApp message** for the same guest. The "Already sent on … Send again?" warning appears.
6. iPad: turn on Airplane Mode, edit the test guest, and close and reopen the app. It opens, shows the change and says **Offline · 1 change waiting**. Turn Airplane Mode off; it says **Synced** and the sheet has the change.
7. Change the test guest's phone number directly in the **Guests** tab, then press **Sync now** in the app. The new number shows.
8. Print the address labels from the laptop (**Invitations › Print addresses**) and check the preview. Try it from the iPad Home Screen app too: if the iPad shows no print dialog there, print from the laptop or from Safari.
9. Delete the test guest. It moves to the **Deleted** tab; its Sent_Log rows stay.

---

## For developers

No build step: plain HTML, CSS and JavaScript modules, served as static files.

```
index.html, manifest.webmanifest, sw.js   page, Home Screen install, offline cache
css/app.css, css/print.css                screen and print styles (same designs as the original)
js/main.js                                start-up, header, tabs, redraw
js/store.js                               device copy of the sheet + all counts and sent rules
js/sync.js                                change queue, sync, conflicts, status
js/actions.js                             taps -> queued changes
js/send.js, js/message.js                 WhatsApp text/links, share sheet, "Mark as sent?"
js/importer.js                            old backup -> sheet records (dry run, then import)
js/print.js                               print layouts and the chart
js/db.js, js/api.js, js/conn.js           IndexedDB, calls to Apps Script, connection
js/views/*.js                             one file per screen
apps-script/Code.gs                       the whole back end (paste into Apps Script)
reference/                                the original single-file app, kept as the spec
tests/                                    automated tests (made-up sample data only)
tools/make-icons.mjs                      redraws the Home Screen icons
```

**How sync works.** Every edit becomes a small queued change, saved in IndexedDB. A field edit carries the value the device saw before the edit. A sync sends the queue to the script, which applies it under `LockService` and returns the whole sheet. The script only writes a field if the sheet still holds the "before" value; otherwise it reports a conflict. Deletes copy rows to **Deleted** first. "Sent" and "Unmarked" are appended to **Sent_Log** with a unique Log ID, so a retried request never logs twice. Requests are `POST` with a `text/plain` body, so browsers send them without a CORS preflight.

**Tests** (Node 18+ and Playwright with Chromium):

```bash
node tests/run-all.mjs
```

The tests run the real `apps-script/Code.gs` in Node against a stand-in for Google Sheets, Drive, Lock, Cache and Properties (`tests/mock/gas.mjs`), and serve the app and that script on two local ports, so the browser makes the same cross-site calls it makes to Google. To try the app locally by hand, run `node tests/mock/server.mjs` and open http://localhost:8080/ (the URL and passcode to connect with are printed).

`tests/fixtures/sample-backup.json` is made-up data in the old app's backup format. Regenerate it with `node tests/fixtures/make-sample-backup.mjs`.
