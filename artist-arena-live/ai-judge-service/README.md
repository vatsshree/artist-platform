# Artist Arena Live AI Judge

The FastAPI service scores the two Phase 4A PNG submissions with local CPU models. It does not store artwork or determine the battle winner.

## Models and score meanings

- **Topic relevance:** OpenCLIP `ViT-B-32-quickgelu`, pretrained checkpoint `openai` from OpenAI's `ViT-B-32.pt` checkpoint (OpenCLIP config digest `40d365715913c9da98579312b702a82c18be219cc2a73407c4526f58eba950af`; Hugging Face mirror `timm/vit_base_patch32_clip_224.openai`). The QuickGELU architecture matches the checkpoint. CLIP cosine similarity is mapped from its theoretical `[-1, 1]` range to `0–100` and clamped.
- **Aesthetic:** LAION Aesthetic Predictor v0.4, `sa_0_4_vit_b_32_linear.pth`, a 512-input linear head for ViT-B/32 image embeddings. The checkpoint is pinned to commit `6d122adad522ab246644d9dc1c6d7a3810ee255f` and verified against SHA-256 `c7b14cead230694acc7b9447974d3cad78003c72da032e402a303b6c2429e85f`. Its raw `1–10` preference prediction is mapped linearly to `0–100` and clamped.
- **Combined score:** `topic_relevance × 0.50 + aesthetic × 0.50`. Weights can be changed through environment variables but must sum to `1.0`.

These are normalized model scores, not percentages of artistic quality. CLIP estimates text/image relevance, not drawing skill. LAION estimates learned aesthetic preference, not objective quality. Both artists receive identical preprocessing and weights. Raw and normalized scores are returned and persisted.

The LAION Aesthetic Predictor source repository declares the MIT license. The OpenAI CLIP model documentation describes intended-use limitations; review the model card and applicable terms before public production deployment. The linear score conversions above are an initial transparent scale, not a calibration against a representative Artist Arena dataset.

The service loads one CLIP model at startup and reuses each normalized image embedding for the aesthetic predictor. CPU inference uses `torch.inference_mode()` and defaults to two Torch threads. OpenCLIP stores its weights in the Hugging Face cache; the LAION checkpoint is cached under `%USERPROFILE%\.cache\artist-arena-live` by default. `MODEL_CACHE_DIR` changes the LAION cache location.

On the development machine, the CLIP weight file is **605,143,284 bytes** and the LAION checkpoint is **3,047 bytes**. Reserve about **1 GB of disk** for model caches/download overhead, in addition to the Python environment. The one-image smoke test on the supplied 731 × 1000 PNG measured **1.387 seconds** image-plus-text inference, **852 MiB working set**, and **1,333 MiB peak process memory** with two CPU threads. Loading the cached models took **10.852 seconds**; that does not include the initial download. These are development-machine measurements, not a guarantee for other hardware.

## Installation and startup (Windows PowerShell)

From `artist-arena-live`:

```powershell
cd ai-judge-service
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install --extra-index-url https://download.pytorch.org/whl/cpu -r requirements.txt
Copy-Item .env.example .env
```

Set `AI_JUDGE_API_KEY` to the same long random value used in `backend\.env`, and set `SUPABASE_URL` to the same Supabase project used by the backend. The AI Judge does **not** need the Supabase service-role key. It accepts only short-lived signed URLs from that configured project and the `live-arena-submissions` bucket.

Start the service:

```powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

The first startup downloads the pretrained CLIP weights and the pinned LAION checkpoint if not cached. Subsequent startups reuse the cache. Startup fails explicitly if either model cannot load.

`TOPIC_RELEVANCE_WEIGHT=0.5`, `AESTHETIC_WEIGHT=0.5`, and `TORCH_NUM_THREADS=2` are the defaults. For a container or remote backend, bind to the appropriate interface and use a private network or HTTPS; do not expose the API key or signed artwork URLs in logs.

## API

`GET /health` reports service health.

`POST /evaluate` requires `x-ai-judge-api-key`. Each `private_url` must be a temporary signed URL for the configured private Supabase bucket. The service downloads at most 10 MiB per PNG, validates its format and dimensions, scores it in memory, and discards the image bytes.

Request:

```json
{
  "battle_id": "86a59fc7-3df0-44d0-bf6d-02f479bcfa00",
  "topic": "Draw a city after rain",
  "artists": [
    {
      "artist_id": "7e8f6101-a998-4b54-a162-f0dca62403e0",
      "private_url": "https://your-project.supabase.co/storage/v1/object/sign/live-arena-submissions/..."
    },
    {
      "artist_id": "96418ee2-180a-4a56-9cf9-27c32b9dc508",
      "private_url": "https://your-project.supabase.co/storage/v1/object/sign/live-arena-submissions/..."
    }
  ]
}
```

Successful response (scores shown illustratively):

```json
{
  "battle_id": "86a59fc7-3df0-44d0-bf6d-02f479bcfa00",
  "topic": "Draw a city after rain",
  "status": "SUCCEEDED",
  "artists": [
    {
      "artist_id": "7e8f6101-a998-4b54-a162-f0dca62403e0",
      "topic_relevance": { "raw": 0.31, "score_0_to_100": 65.5 },
      "aesthetic": { "raw": 5.8, "score_0_to_100": 53.33 },
      "combined_score_0_to_100": 59.41
    },
    {
      "artist_id": "96418ee2-180a-4a56-9cf9-27c32b9dc508",
      "topic_relevance": { "raw": 0.24, "score_0_to_100": 62.0 },
      "aesthetic": { "raw": 6.1, "score_0_to_100": 56.67 },
      "combined_score_0_to_100": 59.34
    }
  ],
  "weights": { "topic_relevance": 0.5, "aesthetic": 0.5 },
  "normalization": {
    "topic_relevance": "CLIP cosine mapped from [-1, 1] to [0, 100].",
    "aesthetic": "LAION raw 1-10 prediction mapped to [0, 100].",
    "combined_score": "Weighted normalized estimate; not artistic-quality percentage."
  },
  "models": {
    "clip": {
      "name": "ViT-B-32-quickgelu",
      "checkpoint": "openai",
      "implementation": "open_clip_torch"
    },
    "aesthetic": {
      "name": "LAION Aesthetic Predictor v0.4 (ViT-B/32)",
      "checkpoint": "sa_0_4_vit_b_32_linear.pth@6d122adad522ab246644d9dc1c6d7a3810ee255f",
      "implementation": "512-input linear predictor"
    }
  },
  "evaluated_at": "2026-01-01T12:00:00Z",
  "inference_time_ms": 1500
}
```

Invalid, unsupported, or oversized artwork returns an explanatory `4xx`; inaccessible Supabase objects return `502`; unavailable models return `503`. The endpoint does not accept arbitrary external image hosts, follow redirects, or persist the artwork.

## NestJS integration and migration

When both artists submit, the NestJS backend transitions the battle to `READY_FOR_JUDGING`, claims one evaluation attempt, obtains Phase 4A five-minute signed URLs, and calls this endpoint using the shared API key. It stores the complete response in `live_arena.ai_judging_results`. `GET /battles/:id/judging` reports progress/results to joined artists; `POST /battles/:id/judging/retry` safely retries a failed or stale attempt. Successful results are immutable. This phase does not determine a winner or complete the battle.

Apply the additive results migration from `artist-arena-live\backend` after confirming `DATABASE_URL` points to the intended Supabase project:

```powershell
npm run migration:show
npm run migration:run
```

Migration: `CreateAiJudgingResults1710000005000`. The migration is created by this implementation but is not automatically applied.

## Tests

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
```
