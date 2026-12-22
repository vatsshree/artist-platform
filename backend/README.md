# Artist Platform Backend

NestJS API for the Artist Platform.

## Image storage

Local development uses `MAIN_UPLOAD_STORAGE=local` and serves uploaded files from `/uploads`. Set `MAIN_BACKEND_PUBLIC_URL` to the backend's reachable origin if it is not `http://localhost:5000`; this is the backend URL, not the frontend URL. The local default uses `PORT` or 5000 and needs no Supabase credentials.

For deployment or to test the hosted storage path locally, set `MAIN_UPLOAD_STORAGE=supabase`, `SUPABASE_URL`, and `SUPABASE_SECRET_KEY` in the main backend environment. Create a separate public Supabase Storage bucket named `artist-platform-assets`. Its public read access matches the existing public feed, shop, avatar, and banner images; the secret key is used only by the backend to upload. Do not use the private Artist Arena battle bucket or expose the secret key to either frontend. Production defaults to Supabase and refuses local disk storage.

The legacy URL migration reads the main database and files in `backend/uploads`. It previews by default; inspect missing files and the preview before applying:

```powershell
npm run migrate:legacy-upload-urls
npm run migrate:legacy-upload-urls -- --apply
```

Applying requires `MAIN_UPLOAD_STORAGE=supabase` and the Supabase settings above. It updates only recognized upload filenames in main-platform `/uploads` URLs, leaves original files in place, and does not migrate Artist Arena records.

## Setup

From this directory:

```powershell
npm install
```

## Email verification and Artist Arena Live

New registrations are created as unverified. The backend sends a six-digit code through the Gmail API over HTTPS; accounts receive a JWT only after successful verification. Existing user records are preserved but marked unverified because their email ownership has not previously been confirmed. Existing users must request a code and verify their email before their next login; this also invalidates their existing access tokens.

Enable the Gmail API in Google Cloud, configure an OAuth client, and authorize the dedicated sender mailbox with the `https://www.googleapis.com/auth/gmail.send` scope to obtain a refresh token. Set `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`, and `MAIL_FROM` from `.env.example` in `backend/.env`. `MAIL_FROM` must be the authorized Gmail mailbox or a send-as alias configured for it. Delivery uses Google's HTTPS OAuth token and Gmail send APIs; it does not use SMTP. Google authorization applies only to the sender mailbox; users continue to register with their own email addresses.

Generate `OTP_SECRET` in PowerShell with:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

`OTP_SECRET` must remain stable across backend restarts and deployments. Changing it invalidates pending codes. Never commit `.env` or expose Gmail OAuth credentials or refresh tokens to the frontend.

Before deploying the new backend code, apply the database migration from the `backend` directory:

```powershell
npm run migration:show
npm run migration:run
```

The migration adds email-verification fields to `public.users` and marks all existing accounts unverified so they must prove email ownership. Production has TypeORM synchronization disabled; do not rely on `synchronize` to apply this schema change.

For Render, use Node.js 22.12 or newer, set the backend root directory to `backend`, and set `NODE_ENV=production`. Configure `DATABASE_URL`, `JWT_SECRET`, `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`, `MAIL_FROM`, `OTP_SECRET`, and the three OTP settings in the service environment, then run `npm run migration:run` before deploying the new code. Also set `MAIN_UPLOAD_STORAGE=supabase`, `SUPABASE_URL`, and `SUPABASE_SECRET_KEY`; Render supplies `PORT`. Use `npm run build` as the build command and `npm run start:prod` as the start command. In the main frontend service, set `NEXT_PUBLIC_ARTIST_ARENA_LIVE_URL` to the deployed Artist Arena Live frontend URL and redeploy so Next.js includes the URL.

The Artist Arena Live backend does not implement email verification. It accepts only main-platform JWTs containing the signed `emailVerified: true` claim. Users may need to sign in again after deployment to obtain a new token.

## Run locally

```powershell
npm run start
npm run start:dev
npm run start:prod
```

## Tests

```powershell
npm run test
npm run test:e2e
npm run test:cov
```
