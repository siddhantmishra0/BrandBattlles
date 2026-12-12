# BrandBattles candidate exercise: Backend Transaction Engineer
## Single-use voucher redemption · TypeScript / REST / PostgreSQL

Timebox: **3 hours target, 4 hours hard stop**, including setup and submission. Stop at four hours and note anything incomplete. Build one route in the supplied Fastify starter. No production repo, real merchants, payments, refunds, apps or Neon account. The grader runs against a seeded PostgreSQL database, the same engine as Neon.

### The contract
`POST /v1/vouchers/:voucherId/redeem`, no body, with fixture `X-Terminal` and required `Idempotency-Key`. Use the supplied server-side merchant mapping (not caller-supplied merchant IDs). A key is scoped to a merchant; it identifies one voucher request and is an opaque, nonempty string of at most 128 characters after trimming.

| Condition | HTTP | Body |
|---|---|---|
| First valid use, unexpired and owned by merchant | 201 | `{ receiptId, voucherId, redeemedAt }` (stable string ID and ISO timestamp) |
| Same merchant/key/voucher after success, including after restart | 200 | Exactly the same receipt |
| Same merchant/key already used successfully on another voucher | 409 | `{"code":"IDEMPOTENCY_CONFLICT"}` |
| Another key attempts an already redeemed voucher | 409 | `{"code":"VOUCHER_ALREADY_USED"}` |
| An unused voucher is expired | 409 | `{"code":"VOUCHER_EXPIRED"}` |
| Unknown voucher or wrong merchant | 404 | `{"code":"VOUCHER_NOT_FOUND"}` in both cases |
| Missing or invalid terminal; then missing or invalid key | 401; 400 | `TERMINAL_UNAUTHORIZED`; `INVALID_IDEMPOTENCY_KEY` |

Check terminal, then key, then voucher ownership. For an owned voucher, resolve an existing successful key (replay or conflict) before checking current voucher state/expiry. Failures don't consume a key or create a receipt. Two requests can run on different app instances: exactly one may redeem a voucher. Persist both the state and receipt atomically, with PostgreSQL enforcing the invariant rather than a process-local lock. Candidate can add constraints or indexes in the supplied schema. Keep the exported `buildApp(pool)`, endpoint, fixtures and the schema contract for the grader.

### Run and submit
- With Docker Compose: `docker compose up --build --abort-on-container-exit --exit-code-from verify`. It uses an isolated PostgreSQL 17 and runs all automated checks. Then `docker compose down -v`. No host ports are needed.
- Alternatively, use a **disposable** local PostgreSQL or Neon test branch. Apply `schema.sql`, set `DATABASE_URL`, run `npm ci`, then `npm test`. Never run the fixture tests on a real database. `npm start` serves the API on port 3000 for manual use.
- Send a private repo or ZIP, your verifier output, time spent and a short note on the database invariant, how an ambiguous network result retries safely, and what you’d monitor in production. No video required. AI/docs allowed; note substantive AI help and be ready to explain your work.
- Do not add unrelated endpoints, cloud deployment, full authentication, UI, merchant dashboards, or real integrations. The terminal header mapping is intentionally synthetic.

### Evaluation
Atomic redemption across instances (30), durable idempotency and restart replay (25), ownership and API states (20), reproducible test evidence (15), clarity (10). Duplicate redemption, cross-merchant access, or in-memory-only correctness is a critical failure.
