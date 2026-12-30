# Artist Platform & Artist Arena Live

A full-stack platform where artists can publish artwork, connect with other creators, sell prints, and compete in real-time live drawing battles judged by AI and a live audience.

<p align="center">
  <a href="https://artist-platform-ashen-six.vercel.app/">
    <strong>🚀 Visit the Live Platform</strong>
  </a>
</p>

## 🎥 Project Demo

Watch the project walkthrough:

[▶️ Watch the project demo](./Video%20Project%2010.mp4)

> **GitHub tip:** Keep `Video Project 10.mp4` in the same directory as this `README.md` for the relative link above to work. You can also upload the video to a GitHub release or a video host and replace the link with its URL.

## 🔗 Project Links

- **Main live demo:** https://artist-platform-ashen-six.vercel.app/
- **Repository:** `artist-platform`
- **Arena:** Separate frontend origin; configure it through the environment variables below.

---

## ✨ Features

### Artist Platform
- Email registration with OTP verification.
- Publish artwork and browse the community feed.
- Like and comment on posts.
- Follow artists and view profiles.
- Notifications and activity updates.
- Marketplace for artwork/prints, buyer inquiries, and manual order-status management.
- Artwork image storage using Supabase Storage.

### Artist Arena Live
- Artists can create, accept, cancel, or withdraw from public battles.
- Artists and spectators join real-time LiveKit rooms.
- Artists mark themselves ready before the competition begins.
- A server-controlled timer manages the drawing and submission phases.
- Artists privately submit PNG artwork.
- AI judging evaluates topic relevance and aesthetics.
- Connected spectators can vote on submissions.
- Results are revealed only after AI judging and audience voting reach terminal states.

### Shared Identity
Arena reuses the main platform's `public.users` accounts and the same JWT secret. The Arena service does not create separate user accounts.

---

## 🏗️ Architecture

```text
Main Next.js app (3000) ──► Main NestJS API (5000) ──► PostgreSQL (public)
                                      │
                                      ├── Supabase Storage (public artwork assets)
                                      └── Gmail OAuth (OTP email)

Arena Next.js app (3002) ─► Arena NestJS API (3003) ─► PostgreSQL (live_arena)
                                      │                └── joins public.users
                                      ├── LiveKit (media rooms, tokens, webhooks)
                                      ├── Socket.IO namespace: /live-arena
                                      └── AI Judge: local FastAPI or hosted Gemini
```

- Main API routes use the `/api` prefix.
- Arena API routes do not use a global prefix.
- Arena frontend uses two API base URLs: one for Arena and one for main-platform login/session operations.
- Media streams directly between the browser and LiveKit. NestJS handles tokens, rooms, state, and webhooks.

---

## 🧰 Tech Stack

| Area | Technologies |
|---|---|
| Main frontend | Next.js App Router, React, TypeScript, Tailwind CSS, Lucide |
| Arena frontend | Next.js, React, TypeScript, LiveKit React components, Socket.IO client |
| Backend | NestJS, TypeORM, PostgreSQL, JWT, Passport, bcrypt, class-validator, Multer |
| Real-time communication | LiveKit, Socket.IO |
| Storage | Supabase Storage, Supabase Postgres |
| Email verification | Gmail OAuth |
| AI judging | Python FastAPI, OpenCLIP, LAION aesthetic predictor, or Google Gemini |
| Image processing | `sharp` (currently unused after simplification) |

---

## 📁 Repository Structure

```text
artist-platform/
├── frontend/                         # Main Next.js application
│   └── src/
│       ├── app/                      # Feed, login, register, profile, marketplace, etc.
│       ├── components/               # Post cards, modals, sidebar, header, etc.
│       ├── context/AuthContext.tsx   # Token and user session
│       └── lib/
│           ├── api.ts                # Main API helpers
│           └── arena-url.ts          # Arena URL helper
│
├── backend/                          # Main NestJS API
│   └── src/
│       ├── auth/                     # Registration, login, OTP, JWT and guards
│       ├── users/                    # Profiles, follows and uploads
│       ├── posts/                    # Posts, likes, comments and uploads
│       ├── notifications/            # Notifications
│       ├── products/                 # Products, inquiries and order states
│       ├── image-storage/            # Local/Supabase image storage
│       └── mail/                     # Gmail sender and templates
│
└── artist-arena-live/
    ├── frontend/                     # Arena Next.js application
    │   └── src/
    │       ├── app/
    │       │   ├── battles/          # Lobby, creation form and battle details
    │       │   ├── watch/            # Spectator live view and voting
    │       │   └── history/          # Completed battles
    │       ├── components/           # Battle, live room, submission and result UI
    │       └── services/api.ts       # Arena API and main login/me helpers
    │
    ├── backend/                      # Arena NestJS API
    │   └── src/
    │       ├── battles/              # Battle lifecycle and active-battle locks
    │       ├── livekit/              # Rooms, tokens, timers, webhooks and sockets
    │       ├── submissions/          # PNG upload and AI judging workflow
    │       ├── voting/               # Audience voting lifecycle
    │       ├── auth/                 # Shared-identity JWT strategy and guard
    │       └── database/             # TypeORM data source and optional Redis health
    │
    └── ai-judge-service/             # Optional local Python FastAPI judge
```

---

## ⚙️ Local Setup

### Prerequisites

- Node.js 20+
- npm
- PostgreSQL (Supabase or local)
- LiveKit server credentials (required for Arena)
- Python 3.10+ (optional, for the local AI judge)
- Redis (optional; can be unset locally)

### 1. Start the Main Backend

```bash
cd backend
cp .env.example .env
npm install
npm run start:dev
```

Main API runs at `http://localhost:5000` and uses the `/api` prefix.

Required main-backend environment variables:

```env
DATABASE_URL=
JWT_SECRET=
OTP_SECRET=
GMAIL_CLIENT_ID=
GMAIL_CLIENT_SECRET=
GMAIL_REFRESH_TOKEN=
MAIL_FROM=
SUPABASE_URL=
SUPABASE_SECRET_KEY=
# Alternatively, SUPABASE_SERVICE_ROLE_KEY may be used.
MAIN_UPLOAD_STORAGE=local
MAIN_BACKEND_PUBLIC_URL=
```

`OTP_SECRET` must be at least 32 bytes. Set `MAIN_UPLOAD_STORAGE` to `local` or `supabase` as appropriate.

### 2. Start the Main Frontend

```bash
cd frontend
cp .env.example .env.local
npm install
npm run dev
```

Main frontend runs at `http://localhost:3000`.

```env
NEXT_PUBLIC_API_URL=http://localhost:5000/api
NEXT_PUBLIC_ARTIST_ARENA_LIVE_URL=http://localhost:3002
```

### 3. Start the Arena Backend

```bash
cd artist-arena-live/backend
cp .env.example .env
npm install
npm run start:dev
```

Arena API runs at `http://localhost:3003` and has no `/api` prefix.

Required Arena environment variables:

```env
DATABASE_URL=
JWT_SECRET=
FRONTEND_URL=
SUPABASE_URL=
SUPABASE_SECRET_KEY=

LIVEKIT_URL=
LIVEKIT_API_KEY=
LIVEKIT_API_SECRET=

AI_JUDGE_PROVIDER=hosted
# For local provider:
AI_JUDGE_URL=
AI_JUDGE_API_KEY=

# For hosted Gemini provider:
GEMINI_API_KEY=
GEMINI_MODEL=
```

Use the same `DATABASE_URL` and `JWT_SECRET` as the main backend. `FRONTEND_URL` should contain the allowed Arena UI origins. Configure either the local or hosted AI provider. `AUDIENCE_VOTING_DURATION_SECONDS` is an optional development override (1–60 seconds), and Redis is optional.

### 4. Start the Arena Frontend

```bash
cd artist-arena-live/frontend
cp .env.example .env.local
npm install
npm run dev
```

Arena frontend runs at `http://localhost:3002`.

```env
NEXT_PUBLIC_API_URL=http://localhost:3003
NEXT_PUBLIC_ARTIST_ARENA_API_URL=http://localhost:5000/api
```

### 5. (Optional) Start the Local AI Judge

```bash
cd artist-arena-live/ai-judge-service
pip install -r requirements.txt
python -m uvicorn app.main:app --port 8000
```

Configure the Arena backend with:

```env
AI_JUDGE_URL=http://localhost:8000
AI_JUDGE_API_KEY=
SUPABASE_URL=
SUPABASE_SECRET_KEY=
```

The local judge needs Supabase access so it can download signed private artwork URLs.

---

## 🔄 Core Application Flows

### Authentication and OTP Verification

1. `POST /api/auth/register` creates an unverified user.
2. A six-digit OTP is generated. Its HMAC-SHA256 digest is stored with a five-minute expiry, a five-attempt limit, and a 60-second cooldown.
3. Gmail API sends the verification email using OAuth refresh-token access.
4. `POST /api/auth/verify-email` verifies the code inside a transaction with a pessimistic lock.
5. Successful verification marks the account as verified and returns a JWT.
6. `GET /api/auth/me` restores the session. Unverified users are rejected at login.

### Publishing Artwork and Image Storage

1. Upload an image through `POST /api/posts/upload`.
2. `MainImageStorageService` stores it locally during development or in a public Supabase bucket in production.
3. Create a post through `POST /api/posts` with a non-empty caption and `imageUrl`.
4. Deletion checks ownership, removes related comments/likes/post data, and deletes the image only when no product still uses that URL.

### Arena Battle Lifecycle

1. A battle is created with status `OPEN`.
2. An opponent accepts it, moving it to `ACCEPTED`. Row locks, sorted artist advisory locks, and a partial unique index protect active-battle constraints.
3. Starting a room creates a `STARTING` session, creates the LiveKit room, and then marks the session `LIVE`. Failures trigger compensation.
4. Artists receive publish-capable LiveKit tokens; spectators receive subscribe-only tokens.
5. Each artist marks ready. When both are ready, the competition starts with an absolute `competitionEndsAt` deadline.
6. A server timer advances through `COMPETITION`, `SUBMISSION`, and `READY_FOR_JUDGING` using stored deadlines.
7. If fewer than two distinct submissions exist when submission expires, the battle is cancelled and the session/room are ended.
8. After the second submission, audience voting is created and AI judging and voting proceed independently.
9. Results are revealed only when both AI judging and voting have reached terminal states.

### AI Judging and Audience Voting

- AI judging evaluates topic relevance and aesthetics on a 0–100 scale and persists the result as JSONB.
- The AI claim workflow tracks attempts and processing state. Stale processing can be reclaimed after five minutes; failed jobs can be retried.
- Hosted judging uses Gemini. Local judging can use OpenCLIP and a LAION aesthetic predictor.
- If connected spectators are present, audience voting opens for 60 seconds by default (a development override is available).
- A spectator must be connected to vote, and each spectator can cast one real vote.
- At least three valid votes are required to determine an audience winner or tie. Otherwise voting may be marked `NOT_HELD` or `INSUFFICIENT_VOTES`.
- AI scores and audience votes are displayed separately; there is no merged winner score.

---

## 📡 API Overview

The APIs are organized around the platform's main features. The main backend uses the `/api` prefix; the Arena backend does not use a global prefix.

### Main API

| Feature | Key operations |
|---|---|
| Authentication | Register, login, verify/resend email OTP, restore session |
| Artwork and posts | Fetch feed, upload images, create posts, like posts, add/read comments |
| Users and profiles | View/update profiles, upload profile images, follow users, view followers/following |
| Notifications | List notifications, mark one or all as read, clear notifications |
| Marketplace | Create/list products, view seller products, send buyer inquiries, update inquiry status |

### Arena API

| Feature | Key operations |
|---|---|
| Battles | Create, list, accept, cancel, withdraw, start and mark ready |
| Live sessions | Request artist/spectator tokens, view session and competition state, send reactions |
| Submissions and judging | Submit artwork, view submissions, check judging status, retry judging, retrieve authorized artwork |
| Audience voting | Check voting status and submit a vote |
| Live infrastructure | Receive LiveKit webhooks, list live battles, check API health |

For exact request/response schemas and parameters, refer to the controllers and DTOs in the respective backend directories.

---

## 🔐 Security and Design Notes

- Main and Arena share JWT authentication through `JWT_SECRET`.
- Arena validates the UUID subject, verified claim, and existence of the user in `public.users`.
- OTP values are stored as HMAC digests and compared with `timingSafeEqual`.
- OTP verification uses pessimistic locking; failed attempts are persisted before the request throws.
- Arena battle operations use pessimistic row locks, sorted PostgreSQL advisory locks, and partial unique indexes.
- Arena submissions are stored in the private Supabase bucket `live-arena-submissions`.
- Private artwork is accessed through short-lived signed URLs (300 seconds) and authorization checks.
- Battle-scoped `BattleRoleGuard` checks roles such as `ARTIST`, `SPECTATOR`, and `PARTICIPANT_OR_COMPLETED`.
- Service transactions re-check battle state, deadlines, and duplicate operations.

---

## ⚠️ Known Limitations and Next Steps

- The marketplace is a demo workflow: order states are manual and there is no payment gateway.
- There is no refresh-token flow or server-side session revocation; logout is currently local-only.
- AI judging runs in-process rather than through a durable background-job queue.
- Socket.IO events are broadcast at the namespace level; clients filter events by `battleId`.
- No-show battles are cancelled when the submission period expires; an automatic forfeit winner is not recorded.
- Automated cleanup of old Supabase files and LiveKit rooms is not included.

---

## 🧪 Testing

Run the following from the relevant application directory.

### NestJS backends

```bash
npm test -- --runInBand
```

### Python AI judge (if enabled)

```bash
python -m unittest discover -s tests -v
```

### Frontends

```bash
npx tsc --noEmit
npm run build
```

---

## 💡 Demo Tip

Use two separate browser profiles for the creator and opponent. A single browser profile shares local storage for the same origin. A third account can join as a spectator and vote.

Without two joined artists, the Arena needs an existing completed battle to display results.

---

## 👨‍💻 Author

**Shreeyanshu Vats**

- **GitHub:** [@vatsshree](https://github.com/vatsshree)
- **Live platform:** https://artist-platform-ashen-six.vercel.app/
