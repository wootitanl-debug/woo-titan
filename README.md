# Woo Titan — Starter Project

This is an initial development scaffold, not a production-ready platform.

## Included
- `apps/web`: Next.js starter website
- `apps/api`: Fastify API with a health endpoint
- `database/migrations`: initial identity foundation draft
- `docs`: implementation status

## Requirements
- Node.js 20+
- pnpm 9+

## Development
Install dependencies from the repository root:
```bash
pnpm install
```

Run the web app:
```bash
pnpm --filter @woo-titan/web dev
```

Run the API:
```bash
pnpm --filter @woo-titan/api dev
```

Review `.env.example` before running services. Never commit real secrets.

## Important
This scaffold is an early foundation only. Authentication, financial ledger posting,
game logic, settlement workers, payments, admin tools, security hardening, tests,
and production deployment are not yet implemented. Do not use it with real users,
real money, or real banking information.
