# KALYA — Database Layer

Supabase (PostgreSQL) schema, migrations, and seeds for the KALYA dating platform.

## Setup

Use the [hosted Supabase guide](../docs/SUPABASE_SETUP.md) for fresh installations and upgrades.
The versioned scripts live in database/migrations. From the repository root run
`node database/build-install.cjs` to assemble an offline installation in database/out/install.sql.
The generator includes the plan seed and database verification. A plain CLI push using the default Supabase directory does not consume this layout.

## Design Principles (from PRD)

- **Adults 18+ only** — `date_of_birth` enforced server-side with age gate.
- **Privacy-first** — RLS policies restrict access to owned data; no public precise location.
- **Mutual consent** — chat only created after request acceptance.
- **Server-enforced quotas** — Free: 2 concurrent chats, 24h cooldown.
- **Audit trail** — moderation actions logged.
