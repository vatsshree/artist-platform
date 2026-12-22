# Live Arena Database

Artist Arena Live reuses the existing Artist Arena Supabase PostgreSQL database through `DATABASE_URL`. It does not create another database or project. All Live Arena-owned tables and TypeORM's migration history table are in the manually provisioned `live_arena` schema. The original `public` tables are not synchronized or migrated.

The Live Arena backend reads its own ignored `backend/.env`. Copy `DATABASE_URL` from `Artist Arena/backend/.env` into it. Authentication also validates the existing Artist Arena JWT, so copy the same `JWT_SECRET` value. No secrets belong in `.env.example`.

## Tables created by the initial migration

### `live_arena.battles`

| Column | Type | Notes |
|:---|:---|:---|
| id | UUID | Primary key |
| creator_user_id | UUID | FK to `public.users(id)` |
| title | VARCHAR(120) | Required |
| description | TEXT | Optional challenge details |
| category | VARCHAR(32) | `HAND_DRAWN` or `DIGITAL_ART` |
| duration_minutes | SMALLINT | 5, 10, 15, 20, 25, 30, or historical 60 |
| competition_format | VARCHAR(32) | `CAMERA` or `SCREEN_SHARE` |
| entry_requirements | TEXT | Optional |
| status | VARCHAR(24) | `OPEN`, `ACCEPTED`, `READY`, `LIVE`, `COMPLETED`, or `CANCELLED` |
| created_at / updated_at | TIMESTAMPTZ | Database-managed timestamps |

### `live_arena.battle_participants`

| Column | Type | Notes |
|:---|:---|:---|
| id | UUID | Primary key |
| battle_id | UUID | FK to `live_arena.battles(id)` |
| user_id | UUID | FK to `public.users(id)` |
| role | VARCHAR(16) | `CREATOR` or `OPPONENT` |
| status | VARCHAR(16) | `JOINED` or `WITHDRAWN` |
| joined_at | TIMESTAMPTZ | Participation timestamp |

The migration adds a unique `(battle_id, user_id)` constraint and a partial unique index allowing at most one joined opponent per battle. Battle acceptance locks the battle row in a transaction before changing its state. `synchronize` and automatic migration execution are disabled.

Run the reviewed migration from `artist-arena-live/backend` only after confirming `DATABASE_URL` points to the intended Supabase project:

```powershell
npm run migration:show
npm run migration:run
```

`migration:run` creates only the two Live Arena tables and their indexes/constraints. It does not alter or delete anything in `public`.
