# Artist Platform Frontend

Next.js frontend for the Artist Platform.

## Setup

From this directory, install dependencies and create a local environment file:

```powershell
npm install
Copy-Item .env.example .env.local
```

Set `NEXT_PUBLIC_API_URL` to the main backend API and `NEXT_PUBLIC_ARTIST_ARENA_LIVE_URL` to the Artist Arena Live frontend. These public values are bundled into the browser; do not put secrets in them.

## Run

```powershell
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

For a production build, run `npm run build` followed by `npm run start`. Use `npm run lint` to check the frontend.
