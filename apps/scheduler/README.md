# Woo Titan WinGo round scheduler

A separate Render Background Worker that creates future WinGo round records.
It does not generate results, settle bets, or reveal seeds.

## Environment
- Required: `DATABASE_URL` (store only in Render secret environment settings).
- Optional: `WINGO_SCHEDULER_POLL_INTERVAL_MS` (default 1000; valid 250–30000).

## Render service
Create a Background Worker from the same repository and branch as the website.
- Build command: `pnpm install` (the repository currently has no committed pnpm lockfile).
- Start command: `pnpm --filter @woo-titan/scheduler start`.
- Add `DATABASE_URL` as a secret environment variable.

## Behaviour
- Reads global `rounds_enabled`, enabled game modes, timing settings, and operating schedules.
- Creates up to three future periods ahead per enabled mode; it never creates the currently running period, so the result worker has time to commit each seed before betting opens.
- Uses a database advisory transaction lock and the unique `(game_mode_id, period_id)` constraint to prevent duplicates.
- Period IDs are UTC timestamps in `YYYYMMDDHHmmss` format.
- Opens at the period boundary, closes after the configured betting window, and draws after the configured draw wait.
- Skips periods outside configured operating schedules.
- Skips a mode if betting window plus draw wait exceeds its duration.
- Does not modify or delete existing rounds. The result worker advances statuses and generates results.
- Test against a non-production database before connecting to the live database.
