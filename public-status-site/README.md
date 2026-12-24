# Standalone Public-Only Bill Status Site

This folder contains the **separate, public-only** web page for **Insured Person (IP) Medical Reimbursement Bill Status** (`ವಿಮಾದಾರರ (IP) ವೈದ್ಯಕೀಯ ಮರುಪಾವತಿ ಬಿಲ್ಲಿನ ಸ್ಥಿತಿ`).

- **Zero staff code:** Contains no staff login, no bills list, no bank account details, and no admin screens.
- **Same live database:** Reads only `/appSettings/publicStatus` (your Admin **Public Portal: Live / Paused** switch) and exact 3-factor SHA-256 hashed records from `/publicBillStatus/{lookupId}` (`IP Number + Serial No. + Last 4 Mobile Digits`).
- **Zero build step:** Just upload `index.html` and `esis-logo.png` to any free static host.

## Option 1: Free Firebase Hosting (Recommended)
1. Install Firebase CLI (once): `npm install -g firebase-tools`
2. Sign in: `firebase login`
3. Inside this `public-status-site` folder, run:
   `firebase deploy --only hosting`
4. Copy the live `https://....web.app` URL shown at the end.

## Option 2: Free Drag-and-Drop (Netlify Drop / Cloudflare Pages)
1. Download or copy the `public-status-site` folder (`index.html` + `esis-logo.png`).
2. Drop the folder onto https://app.netlify.com/drop (or Cloudflare Pages).
3. Copy the live `https://...` URL it gives you.

## Connect It to Your Ack Slip QR Codes
1. Open your main ledger app as **Admin**.
2. Click **QR Link** on the **Dashboard** or **Bill Receive**.
3. Paste your new standalone public URL (e.g. `https://automated-phosphene-lc43l.web.app` or your custom domain `https://status.your-office.in`).
4. Click **Save for All Computers**.
