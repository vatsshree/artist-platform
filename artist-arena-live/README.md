# Artist Arena Live

Artist Arena Live is a separate application beside the existing Artist Arena platform. It reuses the existing Supabase PostgreSQL database and JWT identity, while keeping all Live Arena tables in the dedicated `live_arena` schema.

## Backend foundation

The NestJS backend currently provides:

- Shared Artist Arena JWT validation using the UUID in `sub`.
- Battle creation, discovery, acceptance, cancellation, and opponent withdrawal.
- TypeORM entities and migrations for battles, participants, persistent live sessions, and final artwork submissions.
- Authenticated LiveKit room lifecycle and role-scoped access tokens.
- Authenticated PNG submissions and permanent WebP artwork stored in a private Supabase Storage bucket.
- A database health check and optional Redis health check.

It does not issue local login tokens or modify the original Artist Arena authentication, schema, or public tables.

## Database configuration

Copy the `DATABASE_URL` and `JWT_SECRET` values from `Artist Arena/backend/.env` into `artist-arena-live/backend/.env`. Keep the values private; neither `.env` nor real credentials belong in source control. The Live backend configures TypeORM's schema as `live_arena`, disables synchronization, and does not run migrations at startup.

Before applying the migration, confirm that `DATABASE_URL` still points to the intended Supabase project:

```powershell
cd artist-arena-live\backend
npm run migration:show
npm run migration:run
```

The migration creates only Live Arena tables and references existing `public.users(id)` UUIDs for ownership and participation.

## Run the backend

From `artist-arena-live\backend`:

```powershell
npm install
npm run start:dev
```

API: `http://localhost:3003`

```powershell
npm run build
npm run typecheck
npm test
```

## Battle API

- `POST /battles` — create an open battle (JWT required).
- `GET /battles` — list open battles by default; optional status/category filters.
- `GET /battles/:id` — get a battle and its participants with usernames from `public.users`.
- `GET /battles/my?view=created|joined|all` — list current-user battles (JWT required).
- `POST /battles/:id/accept` — accept an open battle (JWT required).
- `POST /battles/:id/cancel` — cancel an open battle as its creator (JWT required).
- `POST /battles/:id/withdraw` — withdraw as an accepted opponent before the live stage (JWT required).

New battles can select a 5, 10, 15, 20, 25, or 30-minute competition duration; the backend cap defaults to 30 minutes. Categories are `HAND_DRAWN` and `DIGITAL_ART`; formats are `CAMERA` and `SCREEN_SHARE`.

An artist may participate in only one active battle at a time. Creating or accepting a battle is rejected while the artist has a joined participation in an `OPEN`, `ACCEPTED`, `READY`, `LIVE`, `SUBMISSION`, `READY_FOR_JUDGING`, or `AUDIENCE_VOTING` battle. Artist LiveKit token issuance and live-session start also check for another active participation. An `OPEN` challenge counts for its creator; cancelling it, withdrawing from an accepted battle, or completing a battle releases the participation.

### Topic selection and timed competition

The existing `battles.description` column remains the sole topic store. `GET /battles/topics` returns the distinct saved descriptions. `POST /battles` accepts the existing custom `description` behavior or a topic mode:

```json
{ "topicMode": "EXISTING", "existingTopic": "Draw a city after rain" }
```

or

```json
{ "topicMode": "RANDOM" }
```

An existing topic must exactly match a saved description. A random topic is selected and saved at battle creation; accepting the battle does not change it.

After both artists have joined the LiveKit room, each calls authenticated `POST /battles/:id/ready`. Readiness is stored on the live session and remains set after disconnect/reconnect. The competition starts once both artists are ready. `GET /battles/:id/competition-state` returns current status, topic, readiness, persisted phase timestamps, server time, and remaining seconds. It can also advance an expired phase when a client reconnects.

`MAX_COMPETITION_DURATION_MINUTES` defaults to `30` (allowed values: 5, 10, 15, 20, 25, or 30). The challenger selects one of those durations when creating a battle. Existing historical 60-minute battle rows are preserved, but their competition duration is capped when the competition starts. `SUBMISSION_DURATION_MINUTES` defaults to `5` (1–60); it is recorded with the competition session. Competition expiry transitions the battle to `SUBMISSION`; submission expiry transitions it to `READY_FOR_JUDGING`. All deadlines are persisted in PostgreSQL, so a backend restart does not reset them. The backend polls for transitions and also advances expired phases on state retrieval.

Apply the additive `ExpandBattleDurationOptions1710000004000` migration to allow new duration values in the existing battle table constraint. It preserves historical 60-minute battle rows.

The `/live-arena` Socket.IO namespace broadcasts these events; clients should filter by `battleId`:

- `artist.ready_changed`
- `battle.started`
- `competition.timer.updated`
- `competition.time.expired`
- `submission.started`
- `submission.timer.updated`
- `submission.deadline.expired`
- `battle.phase.changed`
- `battle.status.changed`
- `submission.received`
- `audience.voting.started`
- `audience.vote.received`
- `audience.voting.closed`
- `audience.voting.skipped`

Apply the additive competition migration before using these endpoints:

```powershell
cd artist-arena-live\backend
npm run migration:show
npm run migration:run
```

## LiveKit backend integration

Set `LIVEKIT_URL`, `LIVEKIT_API_KEY`, and `LIVEKIT_API_SECRET` in `backend/.env`. The secret remains backend-only. Apply the new additive migration with the migration commands above; TypeORM synchronization remains disabled.

The current battle schema has no GLOBAL/FRIEND visibility field or friend-invite access rules. Existing open battles are listed publicly. A battle can start only after it is accepted and both creator and opponent are joined. Either joined artist can request an artist token. The live competition ends through the backend-controlled timer and transitions to submission; artists cannot manually end the battle. Artist tokens can publish camera, microphone, and screen-share tracks and subscribe to streams. Authenticated spectators can receive subscribe-only tokens for public live battles.

New endpoints:

- `POST /battles/:id/start` — start an accepted battle and create its persistent LiveKit room (JWT required).
- `POST /battles/:id/live-token` — issue a one-hour artist token (JWT and joined participation required).
- `POST /battles/:id/spectator-token` — issue a 30-minute subscribe-only spectator token (JWT required).
- `GET /live-battles` — list public battles with active live sessions.
- `GET /battles/:id/live-session` — retrieve the persisted session and current LiveKit room information.
- `POST /battles/:id/reactions` — broadcast a `HEART` or `THUMBS_UP` from a connected spectator (JWT required; artists cannot react).
- `POST /livekit/webhook` — receive signed LiveKit room/participant events.

Configure the LiveKit project webhook to POST to the deployed backend's `/livekit/webhook` endpoint. The backend verifies the SDK signature using the configured LiveKit credentials and emits `battle.started`, `artist.joined`, `artist.disconnected`, and `battle.ended` events on the Socket.IO `/live-arena` namespace. Spectator reactions are emitted as ephemeral `battle.reaction` events and are not stored. Room creation against the configured LiveKit project requires runtime connectivity and has not been externally smoke-tested here.

## Phase 4A artwork submissions

The backend accepts one final PNG per joined artist during the persisted `SUBMISSION` window. PNG files are validated by MIME type, filename extension, PNG signature, and a 10 MiB size cap. Resubmission is not allowed. The file is uploaded to the private `live-arena-submissions` Supabase Storage bucket under `<battleId>/<artistId>/<uuid>.png`; only the storage path and submission metadata are written to `live_arena.artwork_submissions`.

Set `SUPABASE_URL` and `SUPABASE_SECRET_KEY` in `backend/.env`; keep the secret key server-side. Existing installations using `SUPABASE_SERVICE_ROLE_KEY` remain supported. New `sb_secret_...` keys are sent only as the `apikey` header, while legacy JWT service-role keys retain Bearer authentication. The bucket is created as private on first use if it does not exist. If both artists submit before the deadline, the backend transitions the battle and live-session phase directly to `READY_FOR_JUDGING`. If only one submits, the existing submission deadline lifecycle proceeds without determining a winner. Submitted PNGs are kept temporarily for AI evaluation. After a successful evaluation and permanent WebP storage, the backend deletes the PNG originals; WebP files remain in the private bucket.

Submission API:

- `POST /battles/:id/submissions` — JWT and joined battle artist required; multipart field `artwork`, PNG only, maximum 10 MiB.
- `GET /battles/:id/submissions` — JWT and joined battle artist required; returns submission status and the server-controlled deadline, but no file paths or artwork URLs.
- `GET /battles/:id/submissions/:artistId/artwork` — JWT and joined battle artist required; returns a five-minute signed URL after both submissions are recorded and judging is ready or complete.
- `GET /internal/battles/:id/submissions` — AI Judge service only; requires `x-ai-judge-api-key` matching `AI_JUDGE_API_KEY`, and returns both five-minute signed URLs only when both final submissions exist.

The `submission.received` Socket.IO event contains submission status only, never artwork content or storage paths. Spectators cannot access submission status or upload controls. Authenticated spectators connected to the room can access short-lived artwork URLs only while audience voting is open. The AI Judge service remains responsible for Phase 4B evaluation; these endpoints only provide authorized access to submitted PNGs.

Apply the additive `CreateArtworkSubmissions1710000003000` migration before using submission endpoints. Copy the same randomly generated `AI_JUDGE_API_KEY` into the backend and AI Judge service environment files; the Supabase service-role key belongs only in the backend environment.

## Phase 4B AI judging

The NestJS backend selects the judge with `AI_JUDGE_PROVIDER=local|hosted` (default: `local`). Both providers use the same submission, voting, retry, persistence, and completion lifecycle; the selected provider and scoring-method version are saved in each new result.

### Local Python provider

The separate FastAPI service loads OpenCLIP `ViT-B-32-quickgelu` with the pretrained `openai` checkpoint and the pinned LAION Aesthetic Predictor v0.4 ViT-B/32 linear checkpoint. Both models run locally on CPU; the CLIP image embedding is reused by the aesthetic predictor. The backend sends short-lived, private Supabase signed URLs to the local service, which fetches the PNG bytes and processes them in memory.

Set `AI_JUDGE_PROVIDER=local`, `AI_JUDGE_URL=http://localhost:8000`, `AI_JUDGE_API_KEY`, and `AI_JUDGE_TIMEOUT_MS` in `backend/.env`. Set the same `AI_JUDGE_API_KEY` and the matching `SUPABASE_URL` in `ai-judge-service/.env`. The Python service does not receive the Supabase service-role key. Both judge providers default to equal `0.5`/`0.5` topic-relevance and aesthetic weights.

### Hosted Gemini API provider

Set `AI_JUDGE_PROVIDER=hosted`, `GEMINI_API_KEY`, and `GEMINI_MODEL` in the Arena backend environment. The key is used only by the backend and is never sent to the frontend. Hosted mode fetches each private PNG through the backend's trusted signed-artwork flow, then makes one independent [Gemini API](https://ai.google.dev/gemini-api/docs/image-understanding) request per artwork with its PNG bytes, MIME type, battle topic, and scoring rubric. The API requests structured JSON scores; the backend validates them and retains the existing combined-score calculation. Python and the local judge URL/key are not needed in hosted mode. Keep `SUPABASE_URL` configured for private storage. `TOPIC_RELEVANCE_WEIGHT` and `AESTHETIC_WEIGHT` in the backend control hosted combined scores; keep them aligned with the Python service when comparing modes. They default to `0.5` and `0.5`.

### Results and failures

Local scores retain raw CLIP cosine and LAION values. Hosted scores are independent 0–100 rubric estimates, with `raw: null` because they have no equivalent CLIP/LAION measurement. The combined score is calculated in the backend from the configured weights and rounded to two decimal places. Results remain estimates, not percentages of artistic quality.

When the second artist submits, the backend starts judging and audience voting through the existing flow. Results and the complete score breakdown are persisted in the existing `live_arena.ai_judging_results` JSONB record; a successful result is reused on refresh and cannot be overwritten by a retry. Joined artists can poll `GET /battles/:id/judging`; `POST /battles/:id/judging/retry` retries failed or stale attempts. Voting may close while judging is failed, but the result remains hidden until judging succeeds and voting is closed or skipped.

For hosted mode, configure only the Gemini credentials and shared storage settings; `AI_JUDGE_URL` and `AI_JUDGE_API_KEY` are local-provider settings. Never put Gemini credentials in the frontend or log signed artwork URLs or image contents. Existing completed evaluations are reused on refresh, and saved judge labels preserve the provider/model metadata on historical local and Cloudflare results.

Apply the additive `CreateAiJudgingResults1710000005000` migration from `artist-arena-live\backend` after confirming `DATABASE_URL` points to the intended Supabase project:

```powershell
npm run migration:show
npm run migration:run
```

The migration has been created but not applied automatically. See [ai-judge-service/README.md](./ai-judge-service/README.md) for installation, startup, model provenance, API details, and tests.

## Phase 4C permanent artwork and results

Apply the additive `PreservePermanentArtwork1710000006000` migration before using permanent artwork retention. It adds `permanent_storage_path` and `temporary_deleted_at` to `live_arena.artwork_submissions`; the existing unique `live_arena.ai_judging_results` row continues to hold the full AI response, including topic, artist IDs, raw and normalized scores, models, weights, evaluation time, and permanent artwork paths.

After the AI result is committed as `SUCCEEDED`, the backend downloads each private PNG through a short-lived signed URL, converts it to WebP with Sharp (quality steps 90, 85, 80, then 75 to target about 2 MiB without resizing), uploads both images to the same private bucket, and transactionally stores their paths. It deletes PNG originals only after those paths and the result metadata are persisted. Conversion or upload failures leave the successful result and original PNGs intact. PNG cleanup failures leave the WebP and result intact; retry `POST /battles/:id/judging/retry` to retry artwork storage or cleanup without rerunning a successful evaluation.

Joined battle artists can view the AI breakdown and private artwork from the battle details page. The artwork endpoint checks that both the requester and requested artist are joined participants and returns five-minute signed URLs. During audience voting, authenticated connected spectators can also retrieve short-lived artwork URLs for comparison. The existing public completed-battle history remains metadata-only. Because the current battle schema has no GLOBAL/FRIEND scope or private-history rules, friend-only battles and privacy-aware public result display are not implemented.

Completed battles are excluded from the manual `db:cleanup-oldest-battles` maintenance script. No automatic battle or permanent-artwork cleanup is configured.

## Phase 5 audience voting and automatic completion

After both artists submit, the existing AI judging request starts immediately. A persisted `PENDING` audience-voting session is also created. The backend checks LiveKit for unique connected spectator user IDs, excluding the two artists. With no spectators it records `NOT_HELD`; otherwise it opens voting with one persisted deadline shared by every viewer. The normal window is exactly 600 seconds. The voting scheduler resumes pending sessions, closes expired sessions, and retries eligible finalization from persisted statuses and deadlines after backend restarts.

Authenticated spectators must be connected to the LiveKit spectator room to vote. The API rejects battle artists, users who are not connected spectators, invalid artist IDs, duplicate votes and votes at or after the deadline. A database unique partial index enforces one real vote per spectator per battle. Vote identities are never included in public responses. Artists have no vote controls.

Audience counts and percentages are persisted independently from the existing AI result. Three valid votes are required for an audience winner or tie; fewer produce `INSUFFICIENT_VOTES`, not a tie. Voting skipped for zero connected spectators is `NOT_HELD`. AI judging and voting close independently; final results are revealed only after AI has succeeded and audience voting has closed or been skipped. Automatic completion is transactional and idempotent. No combined score or overall-winner formula is used.

New endpoints:

- `GET /battles/:id/audience-voting` — return voting status and the shared deadline to authenticated users; counts and outcome are withheld until results are ready.
- `POST /battles/:id/audience-votes` — submit one vote as a currently connected authenticated spectator. JSON body: `{"artistId":"<creator-or-opponent-uuid>"}`.
- `POST /internal/dev/battles/:id/audience-votes/simulate` — local development simulator; requires `NODE_ENV=development`, `ENABLE_AUDIENCE_VOTE_SIMULATOR=true`, and the `x-audience-vote-simulator-key` header matching `AUDIENCE_VOTE_SIMULATOR_KEY`. It also requires both artists' submissions:

```powershell
$headers = @{ "x-audience-vote-simulator-key" = "your-local-simulator-key" }
$body = @{
  scenario = "ARTIST_A_WINS"
  artistAVotes = 3
  artistBVotes = 1
} | ConvertTo-Json
Invoke-RestMethod -Method Post `
  -Uri "http://localhost:3003/internal/dev/battles/<battle-id>/audience-votes/simulate" `
  -Headers $headers -ContentType "application/json" -Body $body
```

Set `scenario` to `ARTIST_A_WINS`, `ARTIST_B_WINS`, `TIE`, `INSUFFICIENT_VOTES`, or `NOT_HELD`, and provide matching non-negative vote counts. A tie needs at least four votes (2–2); insufficient votes must total fewer than three; `NOT_HELD` uses zero votes. Each test run and generated vote is marked simulated and stored separately; simulated votes are never included in real totals or final outcomes. There are no simulator controls in the frontend.

Only local development can shorten the timer with `AUDIENCE_VOTING_DURATION_SECONDS` (integer 1–600). Production always uses 600 seconds and rejects simulator requests regardless of simulator flags or duration values. Additive migration `1710000007000-AddAudienceVoting` creates the session, vote, and simulator tables and updates allowed battle/phase statuses. Apply it only after confirming `DATABASE_URL`:

```powershell
cd artist-arena-live\backend
npm run migration:show
npm run migration:run
```

The simulator validates vote calculation and persistence in isolated test records; it does not alter the real battle's voting state or force battle completion.

## Other applications

The independent Next.js frontend remains in `frontend/`; the independent FastAPI AI service remains in `ai-judge-service/`. Neither is needed to run or test the NestJS Battle module.

## Frontend integration

The Live frontend uses the battle endpoints documented above. Configure its public API URLs in `frontend/.env.local` (copy from `frontend/.env.example`):

- `NEXT_PUBLIC_API_URL=http://localhost:3003` — Live Arena NestJS API.
- `NEXT_PUBLIC_ARTIST_ARENA_API_URL=http://localhost:5000/api` — existing Artist Arena authentication API.

Run the frontend from `artist-arena-live\frontend`:

```powershell
npm install
npm run dev
```

The frontend runs at `http://localhost:3002`. Sign-in calls the existing Artist Arena `POST /api/auth/login` and `GET /api/auth/me` endpoints. The Live app keeps the returned JWT in its own browser-origin local storage and sends it as a Bearer token to authenticated Live API requests; it never stores the password. This is direct API login, not SSO, and users must sign in separately in the Live app.

The Battles page supports custom, saved, and backend-randomized topic selection, plus the backend's create, accept, cancel, and withdraw operations. Battle details show the saved topic. On an accepted battle, either joined artist can start and join its LiveKit room from the battle details page. Artists can publish camera, microphone, and screen share, subscribe to the other artist's tracks, leave the room, mark themselves ready, view the shared competition/submission countdown and phase, and upload one final PNG during the submission phase. The backend timer automatically transitions the competition to submission; artists cannot manually end it. Joined artists can view submission status and the final independently persisted AI and audience outcomes. Watch Live loads active public battles from `GET /live-battles`; signed-in users can join as subscribe-only spectators, see a live spectator count, send heart and thumbs-up reactions, view artist readiness and synchronized countdowns, and compare/vote on both submitted artworks during the voting window. Voting results and AI scores are revealed together only after both are ready. Friend challenges/private-history filtering remain unavailable because the backend has no battle type, invitee, or private-listing support. History lists `COMPLETED` battles and their participant usernames.

The frontend requires `NEXT_PUBLIC_API_URL` for the Live Arena API and `NEXT_PUBLIC_ARTIST_ARENA_API_URL` for the existing sign-in API. The LiveKit server URL and access token are returned by the authenticated backend endpoints; no LiveKit key or secret is needed in the frontend environment.

## Deferred functionality

SSO and chat are not implemented.
