# Local Jobs – Backend

Zero-dependency Node.js 18+ API server and static file host for Local Jobs.

## Structure

- `server.js` — HTTP server factory (`createApp`) and static file server with path-traversal protection and security headers.
- `src/config.js` — Environment configuration (`PORT`, `FRONTEND_DIR`, `DB_FILE`, domain enums, rate limits).
- `src/auth.js` — Phone normalization, `scrypt` password hashing, `crypto.timingSafeEqual` verification, and sliding-window rate limiter.
- `src/store.js` — Atomic file persistence (`data.json.tmp` → `data.json`), automatic `seed.json` hydration, and 30-day session expiration.
- `src/routes.js` — RESTful JSON API routes.
- `tests/api.test.js` — Automated integration tests using `node:test` and `node:assert/strict`.

## Run & Test

```bash
node server.js
node --test tests/*.test.js
```

Environment options:
- `PORT=8080` — custom port (default `3000`)
- `FRONTEND_DIR=/path/to/frontend` — custom frontend directory
- `DB_FILE=/path/to/data.json` — custom database file path

## API Endpoints

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `GET` | `/api/health` | No | Server health, uptime, and counts |
| `GET` | `/api/data` | No | List open jobs and worker profiles |
| `GET` | `/api/me` | Bearer | Current user, worker profile, and posted jobs |
| `POST` | `/api/signup` | No | Create account (`worker` or `finder`), returns token |
| `POST` | `/api/signin` | No | Sign in with role validation, returns token |
| `POST` | `/api/signout` | Bearer | Revoke current session token |
| `POST` | `/api/jobs` | Bearer | Create a new job posting |
| `PATCH` | `/api/jobs/:id` | Bearer (owner) | Update job fields or toggle `open`/`filled` |
| `DELETE` | `/api/jobs/:id` | Bearer (owner) | Delete a job posting |
| `POST` | `/api/workers` | Bearer | Create or update (upsert) worker profile |
| `PATCH` | `/api/workers/me` | Bearer | Toggle worker availability (`available: boolean`) |
