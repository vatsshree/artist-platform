Artist Platform & Artist Arena Live
A full-stack platform where artists publish artwork, follow each other, sell prints, and compete in real-time live drawing battles judged by both AI and a live audience.

Live demo (Main): https://artist-platform-ashen-six.vercel.app/
Arena: separate frontend origin (see below)
Repo: artist-platform

What it does
Artist Platform: register with email OTP verification, publish artwork, like/comment/follow, notifications, profiles, marketplace (products + buyer inquiries with manual order states), image storage on Supabase Storage.

Artist Arena Live: two artists create/accept a public battle, join a LiveKit live room, mark ready, draw under a server-owned timer, submit private PNGs, then get scored by AI (topic relevance + aesthetics) and an audience vote (if spectators are connected). Results are revealed only after both outcomes exist.

Shared identity: Arena reuses the main platform's public.users accounts via the same JWT secret; Arena does not create users.

Architecture
text
Main Next.js app (3000) ──► Main NestJS API (5000) ──► PostgreSQL (public)
                                      │
                                      ├── Supabase Storage (public artwork assets)
                                      └── Gmail OAuth (OTP mail)

Arena Next.js app (3002) ─► Arena NestJS API (3003) ─► PostgreSQL (live_arena)
                                      │                └─ joins public.users
                                      ├── LiveKit (media rooms/tokens/webhooks)
                                      ├── Socket.IO namespace /live-arena (events)
                                      └── AI Judge: local FastAPI or hosted Gemini
Main API routes are prefixed with /api.

Arena API routes have no global prefix.

Arena frontend uses two base URLs: Arena API and main API (for login/me).

Media goes browser ↔ LiveKit directly; Nest handles tokens, rooms, state, webhooks.

Tech stack
Frontend: Next.js (App Router), React, TypeScript, Tailwind CSS, Lucide icons, LiveKit React components, Socket.IO client

Backend: NestJS, TypeORM, PostgreSQL, JWT/Passport, bcrypt, class-validator, Multer, Socket.IO

Media/Realtime: LiveKit (rooms, tokens, webhooks), Socket.IO

Storage/Auth extras: Supabase Storage, Supabase Postgres, Gmail OAuth (refresh token → access token) for verification mails

AI judging: local Python FastAPI (OpenCLIP + LAION aesthetic predictor) or hosted Google Gemini (JSON schema scoring)

Image processing: sharp (currently unused after simplification; see notes)

Repository layout
text
frontend/                      Main Next.js app
  src/app/                     Routes (feed, login, register, verify-email, profile, marketplace, history…)
  src/components/              PostCardGrid, modals, Sidebar, TopHeader, etc.
  src/context/AuthContext.tsx  Token/user session
  src/lib/api.ts               Main API helpers
  src/lib/arena-url.ts         Arena link helper

backend/                       Main NestJS API
  src/auth/                    Register/login/OTP/verify/resend, JWT strategy, guards
  src/users/                   Profiles, follow, uploads
  src/posts/                   Posts, likes, comments, uploads
  src/notifications/           Inbox
  src/products/                Products, inquiries, order states
  src/image-storage/           Local/Supabase image storage + legacy migration
  src/mail/                    Gmail sender + templates

artist-arena-live/
  frontend/                    Arena Next.js app
    src/app/battles/           Lobby, create form, battle detail
    src/app/watch/             Spectator live view + voting
    src/app/history/           Completed battles
    src/components/            BattleCard, CompetitionStatusPanel, LiveRoomPanel,
                               ArtworkSubmissionPanel, Voting, BattleResultsPanel
    src/services/api.ts        Arena API helpers (plus main login/me helpers)

  backend/                     Arena NestJS API
    src/battles/               Create/accept/cancel/withdraw, active-battle locks
    src/livekit/               Rooms, tokens, live sessions, timers, webhooks,
                               socket gateway, competition state
    src/submissions/           PNG upload, private storage, AI claim/judge/persist
    src/voting/                Pending/open/close voting, completion hook
    src/auth/                  Arena JWT strategy + guard (shared identity)
    src/database/              TypeORM data source, redis health (optional)

  ai-judge-service/            Optional Python FastAPI local judge (OpenCLIP + LAION)
Local setup
Prerequisites
Node.js 20+, npm

PostgreSQL (Supabase or local)

LiveKit server credentials (for Arena)

Optional: Python 3.10+ for local AI judge

Optional: Redis (Arena health check; can be unset locally)

1) Main backend
bash
cd backend
cp .env.example .env   # fill values
npm install
npm run start:dev      # http://localhost:5000, prefix /api
Required env (main): DATABASE_URL, JWT_SECRET, OTP_SECRET (≥32 bytes), Gmail OAuth vars (GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN, MAIL_FROM), Supabase storage vars (SUPABASE_URL, SUPABASE_SECRET_KEY or SUPABASE_SERVICE_ROLE_KEY), MAIN_UPLOAD_STORAGE=local|supabase, MAIN_BACKEND_PUBLIC_URL.

2) Main frontend
bash
cd frontend
cp .env.example .env.local
npm install
npm run dev            # http://localhost:3000
Env: NEXT_PUBLIC_API_URL=http://localhost:5000/api, NEXT_PUBLIC_ARTIST_ARENA_LIVE_URL=http://localhost:3002.

3) Arena backend
bash
cd artist-arena-live/backend
cp .env.example .env
npm install
npm run start:dev      # http://localhost:3003, no /api prefix
Required env: same DATABASE_URL and JWT_SECRET as main, FRONTEND_URL (allowed Arena UI origins), SUPABASE_URL + SUPABASE_SECRET_KEY (private submissions bucket), LiveKit (LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET), AI provider (AI_JUDGE_PROVIDER=local|hosted; local: AI_JUDGE_URL, AI_JUDGE_API_KEY; hosted: GEMINI_API_KEY, GEMINI_MODEL), optional AUDIENCE_VOTING_DURATION_SECONDS (dev override 1–60), optional Redis.

4) Arena frontend
bash
cd artist-arena-live/frontend
cp .env.example .env.local
npm install
npm run dev            # http://localhost:3002
Env: NEXT_PUBLIC_API_URL=http://localhost:3003, NEXT_PUBLIC_ARTIST_ARENA_API_URL=http://localhost:5000/api.

5) Optional local AI judge
bash
cd artist-arena-live/ai-judge-service
pip install -r requirements.txt
python -m uvicorn app.main:app --port 8000
Configure AI_JUDGE_URL=http://localhost:8000, AI_JUDGE_API_KEY, and Supabase origin/key so the service can download signed private URLs.

Core flows
Auth + OTP (main)
POST /api/auth/register creates unverified user (emailVerified=false), issues 6-digit OTP (HMAC-SHA256 digest stored, 5 min expiry, 5 attempts, 60s cooldown).

Mail sent via Gmail API (OAuth refresh token → access token, raw MIME).

POST /api/auth/verify-email verifies inside a transaction with a pessimistic lock; wrong attempts are persisted before throwing (throw after commit); correct code sets verified and returns JWT.

GET /api/auth/me restores session; unverified users are rejected at login.

Publish + image storage
Upload (POST /api/posts/upload) → MainImageStorageService (local uploads/ in dev, Supabase public bucket in prod).

Create post (POST /api/posts) with caption (DTO requires non-empty) + imageUrl.

Delete checks ownership, removes comments/likes/post, deletes image only if no product still uses that URL.

Arena battle lifecycle
Create (OPEN) → accept (ACCEPTED) with row lock + sorted artist advisory locks + one-opponent partial unique index.

Start room: tx1 creates session STARTING, then LiveKit.createRoom, then tx2 sets LIVE; compensation ends room/marks failed on error.

Artist/spectator LiveKit tokens (artist 60m publish camera/mic/screen; spectator 30m subscribe-only, identity spectator-<userId>-<uuid>).

Ready: each artist sets readiness timestamp; when both ready, competition starts with absolute competitionEndsAt.

Timer: 1s loop advances COMPETITION → SUBMISSION → READY_FOR_JUDGING using stored deadlines (late ticks advance from stored end time). No-show: at submission expiry, fewer than 2 distinct submissions → battle CANCELLED, session ENDED, room ended, active slots released.

Second submission creates a PENDING audience voting row and moves battle to READY_FOR_JUDGING; controller triggers AI judging and voting independently.

AI claim: attemptCount + PROCESSING, 5-min stale reuse, SUCCEEDED reused, FAILED retryable; hosted Gemini scores topic relevance + aesthetic (0–100) with weights; persisted as JSONB. No permanent conversion pipeline — the uploaded PNG is the single stored file.

Voting: if connected spectators > 0 → OPEN for 60s (dev override allowed) and battle AUDIENCE_VOTING; votes require connected spectator, one real vote per spectator, minimum 3 valid votes for a winner/tie; otherwise NOT_HELD/INSUFFICIENT_VOTES.

Completion: completeIfReady requires voting terminal (CLOSED|NOT_HELD with outcome) and AI terminal (SUCCEEDED, or FAILED per simplified flow). Battle COMPLETED, session ENDED, room ended. Results stay hidden until then.

Results UI polls AI + voting status, fetches short-lived signed artwork URLs, shows artworks, AI scores (or failure reason), and audience votes separately (no merged winner).

API reference (selected)
Main (/api)
POST /auth/register, POST /auth/verify-email, POST /auth/resend-verification, POST /auth/login, GET /auth/me

GET /posts, POST /posts/upload, POST /posts, POST /posts/:id/like, POST /posts/:id/comment, GET /posts/:id/comments

GET /users/profile?username=, GET /users/:id/followers|following, POST /users/upload, PATCH /users/profile, POST /users/:id/follow, GET /users/:id/is-following

GET /notifications, PATCH /notifications/:id/read, PATCH /notifications/read-all, DELETE /notifications/clear-all

POST /products, GET /products, GET /products/seller/:sellerId, DELETE /products/:id, POST /products/:id/inquire, GET /products/inquiries/my-orders, PATCH /products/inquiries/:id/status

Arena (no prefix)
POST /battles, GET /battles, GET /battles/my, GET /battles/:id, GET /battles/topics, POST /battles/:id/accept|cancel|withdraw|start|ready

POST /battles/:id/live-token, POST /battles/:id/spectator-token, GET /battles/:id/competition-state, GET /battles/:id/live-session, POST /battles/:id/reactions

POST /battles/:id/submissions, GET /battles/:id/submissions, GET /battles/:id/judging, POST /battles/:id/judging/retry, GET /battles/:id/submissions/:artistId/artwork

GET /battles/:id/audience-voting, POST /battles/:id/audience-votes

POST /livekit/webhook, GET /live-battles, GET /health

Security & design notes
JWT shared between main/Arena via JWT_SECRET; Arena verifies UUID subject + verified claim + existence in public.users.

Main OTP: HMAC digest with OTP_SECRET, timingSafeEqual, pessimistic lock, attempts persisted even when request fails (throw after transaction commit).

Arena concurrency: battle row pessimistic_write, sorted pg_advisory_xact_lock per artist, partial unique indexes (one joined opponent, one active room per battle, one real vote per spectator), claim/attempt identity checks for AI.

Private Arena submissions live in private Supabase bucket live-arena-submissions; access only through signed URLs (300s) with authorization checks.

RBAC: battle-scoped BattleRoleGuard (ARTIST, SPECTATOR, PARTICIPANT_OR_COMPLETED) applied on Arena routes; service transactions still re-check state/deadline/duplicates.

Socket.IO namespace /live-arena broadcasts events; clients filter by battleId. No JWT handshake/per-battle room auth (known improvement).

Known limitations / next steps
No refresh-token/session revocation; logout is local-only.

Arena AI judging runs in-process (no durable queue); stale PROCESSING needs 5-min reclaim/manual retry.

Socket events are not authenticated per battle (namespace broadcast + client filter).

Marketplace is demo-only: manual status transitions, no payment gateway; cancelling an inquiry does not restock (and split 50/50 refund state is not modeled).

Voting duration default is 60s; README/tests mention 600s (discrepancy).

Results panel can keep polling after results are complete.

No-show/forfeit handling cancels battles at submission expiry; no automatic winner is recorded.

No automatic cleanup of old Supabase storage objects / LiveKit rooms on DB cleanup script (only warns).

Scripts (Arena backend)
bash
# Legacy localhost upload migration (main backend):
npm run <migration-script> -- --dry-run
npm run <migration-script> -- --apply

# Clean up battles (Arena backend, DB cascade only; ends no rooms/deletes no storage):
npm run db:cleanup-oldest-battles --            # dry-run preview of all
npm run db:cleanup-oldest-battles -- --apply    # delete all
npm run db:cleanup-oldest-battles -- --count=5 --apply
Testing
bash
# Backend (each Nest app)
npm test -- --runInBand

# Python AI judge (if used)
python -m unittest discover -s tests -v

# Frontend
npx tsc --noEmit
npm run build
Demo tip
Use two separate browser profiles (same profile shares localStorage for the same origin) for creator/opponent; a third account can watch and vote. Without two joined artists, Arena requires an existing completed battle to show results.

Author
Shreeyanshu Vats
GitHub: vatsshree
Live: https://artist-platform-ashen-six.vercel.app/

