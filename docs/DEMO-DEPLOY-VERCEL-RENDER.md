# Temporary client demo: website on Vercel, API on Render, database on a Neon branch

Use this only so the client can test. It is NOT for real money. Free plans sleep when nobody uses them, so the first page after a quiet time can take about a minute.

## 0. Make a separate demo database (so test data never touches the real database)
1. Neon console, project `datainvest-live`, **Branches**, **Create branch**, name `demo`, parent `production`.
2. On the `demo` branch press **Connect** and keep two strings: the pooled one (`-pooler`) and the direct one.
3. The demo branch already has the admin account and the FAQ/legal text. Investors the client registers stay in this branch only.

## 1. API on Render
1. Push this repository to GitHub (already done for branch `adil-dev`).
2. Render, **New**, **Blueprint**, pick the repository and the branch. It reads `render.yaml`.
3. Fill the secret boxes:
   - `DATABASE_URL` and `DIRECT_URL`: the two strings from the **demo** branch.
   - `JWT_ACCESS_SECRET`, `FIELD_ENCRYPTION_KEY`, `HMAC_KEY`: copy the same three values from `apps/api/.env` on your PC (the demo branch was copied from data made with them).
   - `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`: the Gmail address and its app password, for example `DataNexaPro <corporationdatabase9@gmail.com>`.
   - `WEB_ORIGINS`: leave empty for now, fill it in step 3.
4. Deploy. When it is live, open `https://<name>.onrender.com/api/health`. It must say `ok`.

## 2. Website on Vercel
1. Vercel, **Add New Project**, import the same repository and branch.
2. **Root Directory**: `apps/web`. Framework: Next.js.
3. **Environment variable**: `API_URL` = `https://<name>.onrender.com` (no slash at the end).
4. Deploy. The website forwards `/api` to Render, so login cookies stay on one address and there is no cross-site problem.

## 3. Join them
1. In Render set `WEB_ORIGINS` = `https://<your-app>.vercel.app` and redeploy the API.
2. Open the Vercel address and log in as the admin.

## 4. The mobile app for the client (no store needed)
On your PC: `cd apps/mobile`, then  
`EXPO_PUBLIC_API_URL=https://<name>.onrender.com/api npx expo start --tunnel`  
The client installs **Expo Go** on the phone and scans the QR code. Your PC must stay on while they test. For a build that runs without your PC, use EAS (needs the client's Apple and Google developer accounts).

## 5. Notes
- Uploaded files (ID photos, receipts) are saved on the server disk. On Render free the disk is wiped at every restart, so uploads disappear. That is fine for a demo only.
- The daily jobs (plan opening and closing, reminders) run only while the free API is awake.
- Real-money mode stays OFF. Nothing here moves real money.

## 6. When the demo is over (stops all charges)
Render: delete the service. Vercel: delete the project. Neon: delete the `demo` branch. Remove your card from Render and Vercel.

## 7. The real launch
Use the VPS plan: one Ubuntu server with Docker and Caddy for the API and website, the Neon `production` branch, a daily backup, SSH by key only, a firewall, and the admin login code switched back on (`security.staffLoginOtp` = true). The deploy files for that come next.
