# Woo Titan WinGo trusted result worker

This is a separate Render Background Worker service. It does not run inside the Next.js website.

## Environment

Required:
- `DATABASE_URL`: same PostgreSQL database used by the application.
- `WINGO_SEED_ENCRYPTION_KEY`: base64 encoding of exactly 32 cryptographically random bytes. Generate with `openssl rand -base64 32`. Keep it only in the Render worker's secret environment settings; never commit it or share it with the website/browser.

Optional:
- `WINGO_WORKER_POLL_INTERVAL_MS`: polling interval, default `1000` (valid 250–30000).

## Render service

Create a **Background Worker** using the same repository and branch as the website.
- Build command: `pnpm install --frozen-lockfile` (if the repository has a committed pnpm lockfile); otherwise `pnpm install`
- Start command: `pnpm --filter @woo-titan/worker start`
- Add `DATABASE_URL` and `WINGO_SEED_ENCRYPTION_KEY` to this worker service only.

## Scope and safeguards

- Uses the existing `game.wingo_outcome_probability_versions` table and snapshots its active p0–p9 weights in a `RESULT_SEED_COMMITTED` round event.
- Commits a SHA-256 hash before `betting_closes_at` and encrypts the seed with AES-256-GCM.
- Derives a reproducible weighted outcome using HMAC-SHA-256 and unbiased rejection sampling.
- Locks round rows and uses unique round keys to avoid duplicate results when multiple worker instances overlap.
- A due round without a pre-close commitment is suspended and receives a failed fairness record; the worker does not invent a late seed.
- This worker stores commitments and reveals in the database; a player-facing public commitment/reveal verification endpoint is a separate follow-up and is not included here.
- Results remain in `DRAWING`; this worker does not settle bets or mark rounds `SETTLED`.
- This worker processes existing round records. It does not create future rounds; a separate round scheduler is still required.

Before production use, verify database permissions and test with non-production rounds. The worker requires permission to read/write the listed `game` tables.
