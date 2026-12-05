# Verification: advance markers (f964fed)

**Date:** 2026-12-05 | **Dependencies reachable:** no (Supabase paused). Browser flow and DB writes NOT RUN.

| Check | Result | Evidence |
| --- | --- | --- |
| npm run verify | PASS | exit 0; 941 tests, 0 fail |
| migration vs schema | PASS | prisma migrate diff (HEAD~1 schema to current) identical to migration.sql; only 2 CREATE TABLE + indexes + FKs, no ALTER/DROP on existing tables |
| marker unit tests | PASS | included in verify; plus 4 scratch edge tests in session scratchpad extra.test.ts, 4/4 pass |
| server action code read | PASS with notes | marker-actions.ts:21-72 |
| page regression read | PASS with notes | page.tsx diff |
| live browser flow, DB writes | NOT RUN | DB unreachable |

Notes: targetCentavos is Int (int32, max about 21.4M pesos); a larger typed advance would make Prisma throw (unhandled). One-open-marker-per-loan is app-level only (two tabs could race). Unique index is (markerId, loanId), not per loan.
