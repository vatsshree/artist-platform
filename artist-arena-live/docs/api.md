# Artist Arena Live API

The NestJS backend listens on port `3003`. Protected operations use an existing Artist Arena JWT in the `Authorization: Bearer <token>` header. The token must contain the existing user's UUID in `sub`; the backend verifies the signature using the shared `JWT_SECRET` and confirms the user exists in `public.users`.

## Health

- `GET /health` — verifies PostgreSQL and any configured Redis connection.

## Battles

- `POST /battles` — authenticated; creates an `OPEN` battle and records its creator.
- `GET /battles` — lists battles; defaults to `OPEN`, supports `status` and `category` filters.
- `GET /battles/my?view=created|joined|all` — authenticated; lists the current user's battles. Defaults to `all`; supports `status` and `category`.
- `GET /battles/:id` — returns one battle and its participants.
- `POST /battles/:id/accept` — authenticated; accepts an open battle as its opponent.
- `POST /battles/:id/cancel` — authenticated; creator may cancel an open battle.
- `POST /battles/:id/withdraw` — authenticated; accepted opponent may withdraw before the live stage, returning the battle to `OPEN`.

New battle durations are 5, 10, 15, 20, 25, or 30 minutes; historical 60-minute rows remain supported. Categories are `HAND_DRAWN` and `DIGITAL_ART`; formats are `CAMERA` and `SCREEN_SHARE`. Apply migration `ExpandBattleDurationOptions1710000004000` before creating battles with the new duration values.

## Artwork submissions

- `POST /battles/:id/submissions` — JWT required; one joined artist submission per battle, multipart field `artwork`, PNG only, maximum 10 MiB, submission phase and deadline enforced.
- `GET /battles/:id/submissions` — JWT required; joined artists only; returns each artist's submitted state, phase, deadline, and remaining seconds. Does not expose storage paths or artwork.
- `GET /battles/:id/submissions/:artistId/artwork` — JWT required; joined artists only; returns a five-minute signed URL once the battle is ready for judging.
- `GET /internal/battles/:id/submissions` — requires `x-ai-judge-api-key`; AI Judge integration endpoint returning both five-minute signed URLs after both artists have submitted.

Storage configuration uses server-only `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`; the backend creates/verifies the private `live-arena-submissions` bucket on first use. `AI_JUDGE_API_KEY` must match the key configured in the separate AI Judge service. The database stores metadata and object paths only, never image bytes. Each artist may submit once; resubmission is disabled. The second successful submission transitions the battle to `READY_FOR_JUDGING` immediately. Deadline expiry with an incomplete submission follows the existing lifecycle and does not determine a winner.

`submission.received` is emitted on `/live-arena` after the database commit and includes only status metadata.

Apply migration `CreateArtworkSubmissions1710000003000` before enabling these routes. The separate AI Judge service must send the shared `AI_JUDGE_API_KEY`; the Supabase service-role key must remain backend-only.

## Not included yet

Authentication issuance/SSO, AI evaluation, audience voting, chat, and result calculation are not implemented here.
