# Artist Arena Live Architecture

Artist Arena Live keeps its frontend, NestJS backend, and AI judge as separate applications. It reuses the existing Artist Arena Supabase PostgreSQL project and JWT identity without changing the original application.

## Current backend data flow

```text
Artist Arena JWT ──Bearer token──> NestJS :3003
                                      │
                                      ├─ Verify JWT_SECRET and UUID sub
                                      ├─ Verify sub exists in public.users
                                      ├─ TypeORM ──> live_arena.battles
                                      └────────────> live_arena.battle_participants
```

TypeORM's default schema is `live_arena`; migration SQL explicitly qualifies every Live Arena table. Foreign keys reference `public.users(id)` only. TypeORM synchronization and startup migrations are disabled.

Final artwork is stored in the separate private Supabase Storage bucket `live-arena-submissions`. The `live_arena.artwork_submissions` table stores only ownership, object path, and submitted timestamp. The NestJS backend mediates uploads and issues short-lived signed URLs only to joined artists after both artists submit, or to the authenticated AI Judge service when the battle is ready for judging.

## Current frontend flow

```text
Browser :3002 ── GET /health, /battles ──> Live NestJS API :3003
Browser :3002 ── POST /api/auth/login,
                 GET /api/auth/me ───────> Existing Artist Arena API
Browser :3002 ── Bearer JWT ─────────────> Live NestJS API :3003
```

The Live frontend uses `NEXT_PUBLIC_API_URL` for the Live backend and `NEXT_PUBLIC_ARTIST_ARENA_API_URL` for the existing identity API. The JWT is kept in the Live app's origin-scoped local storage and sent only with authenticated battle requests. This is direct API login, not SSO; passwords are not persisted. The original Artist Arena application is not changed.

The backend currently models only public/global battles. Friend invitations and private visibility are not available. Battle detail responses join participant UUIDs to `public.users` to include usernames without adding schema or authentication changes. The frontend shows actual `LIVE`/`COMPLETED` battle data but does not implement streaming or invent results.

## Battle acceptance

Accept/cancel/withdraw operations run inside PostgreSQL transactions. Battle state is selected with a pessimistic write lock before authorization and transition checks. A partial unique index also limits a battle to one joined opponent; a unique `(battle_id, user_id)` constraint prevents duplicate participation.

Implemented states/transitions are:

- Creation: `OPEN`.
- Acceptance: `OPEN` → `ACCEPTED`.
- Accepted opponent withdrawal: `ACCEPTED` → `OPEN`.
- Creator cancellation: `OPEN` → `CANCELLED`.
- `READY`, `LIVE`, and `COMPLETED` are reserved for later stages.

## Separate live and judging features

LiveKit streaming and Socket.IO events are implemented in the Live Arena backend. Final PNG submissions use private Supabase Storage with metadata in `live_arena`; AI evaluation, audience voting, and result calculation remain deferred to later phases.
