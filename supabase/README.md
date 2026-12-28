# Supabase folder

This folder is deployed by the Supabase GitHub integration. Every push to `main` applies any
migration in `migrations/` that the production database has not run yet, in filename order.

| File | Purpose |
|---|---|
| `migrations/*_schema.sql` | Tables, enums, profile trigger, double-booking index |
| `migrations/*_policies.sql` | Row level security |
| `migrations/*_functions.sql` | Booking, hold, cancel and search functions |
| `migrations/*_seed_catalog.sql` | Cities, operators, buses, trips, boarding and dropping points |
| `migrations/*_grants.sql` | Data API access for signed-in users |
| `config.toml` | Local and preview-branch settings; not applied to production |
| `seed.sql` | Test data for local and preview branches only |

## Changing the database

1. Never edit a migration that has already been deployed.
2. Add a new file named `YYYYMMDDHHMMSS_short_name.sql` with the change.
3. If you change fares or refunds, update `src/lib/fare.ts` or `src/lib/refund.ts` and the jest tests too.
4. Push to `main`. Check the result in the Supabase dashboard or on the commit's checks in GitHub.
