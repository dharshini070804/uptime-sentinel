# ◉ Uptime Sentinel

A MERN-stack website monitoring tool. Add the URLs you care about, and Uptime Sentinel checks them on a schedule, records response times, and **automatically opens and resolves incidents** when a site goes down and recovers.

## The problem it solves

Teams usually find out a site is down from their users. Uptime Sentinel gives a small team a single place to see which services are up, how fast they respond, and a timeline of outages, without setting up a heavyweight monitoring stack.

## Features

- **Auth**: register / login with JWT; every user sees only their own data.
- **Monitors**: create, edit, pause/resume, delete; configurable interval (30–3600 s) and expected HTTP status.
- **Scheduler**: a background job probes every due monitor, with timeouts and no overlapping checks per monitor.
- **Automatic incidents**: first failed check opens one incident (no duplicates while it stays down); first successful check resolves it and records the duration.
- **Dashboard**: totals, up/down counts, open incidents; auto-refreshes every 15 s.
- **Monitor detail**: 24 h uptime %, average response time, response-time chart, recent checks, incident history.
- **"Check now"** button for an immediate manual probe.
- **Safety & robustness**: request validation (zod), central error handler with a consistent JSON error shape, SSRF protection (private/loopback URLs rejected), 30-day automatic cleanup of check history (MongoDB TTL index).

## Tech stack

| Layer | Tech |
|-------|------|
| Database | MongoDB + Mongoose |
| Backend | Node.js, Express, JWT, bcryptjs, zod, axios |
| Frontend | React 18, Vite, React Router, Recharts |
| Testing | Jest, Supertest, mongodb-memory-server |

## Architecture

```
React (Vite)  ──/api──▶  Express routes ──▶ validate (zod) ──▶ auth (JWT) ──▶ controllers
                                                                                │
                                         scheduler (setInterval tick) ──▶ checker service
                                                                                │
                                                          Mongoose models ◀─────┘
                                                  User · Monitor · Check · Incident  ──▶ MongoDB
```

```
server/src
├── app.js, server.js        app factory (testable) / process entry point
├── config/db.js             Mongo connection
├── models/                  User, Monitor, Check (TTL), Incident
├── middleware/              auth (JWT), validate (zod), error (central handler)
├── controllers/             auth, monitors, incidents + dashboard
├── routes/index.js          all routes in one place
├── services/checker.js      probe(), runCheck(), scheduler, pure decideIncidentAction()
└── utils/                   AppError, asyncHandler, urlSafety (SSRF guard)
client/src
├── api.js                   axios instance, token injection, error formatting
├── context/AuthContext.jsx  session state
├── components/              Layout, MonitorForm, StatusBadge
└── pages/                   AuthPage, DashboardPage, MonitorDetailPage, IncidentsPage
```

**Key design decision:** the incident open/resolve rule lives in a small pure function (`decideIncidentAction`) so it can be unit-tested without a database; `runCheck` just applies its result.

### Data model

| Collection | Important fields |
|-----------|------------------|
| users | name, email (unique), password (bcrypt hash, `select: false`) |
| monitors | user, name, url, intervalSeconds, expectedStatus, active, status, lastCheckedAt, lastResponseMs |
| checks | monitor, status, statusCode, responseMs, error, checkedAt (TTL 30 d) |
| incidents | monitor, user, status (open/resolved), cause, startedAt, resolvedAt |

## API

All routes are under `/api`. Everything except `health`, `auth/register`, `auth/login` needs `Authorization: Bearer <token>`.

| Method | Route | Purpose |
|--------|-------|---------|
| POST | /auth/register, /auth/login | Get a JWT |
| GET | /auth/me | Current user |
| GET / POST | /monitors | List / create |
| GET / PUT / DELETE | /monitors/:id | Read / update / delete (also deletes its checks and incidents) |
| POST | /monitors/:id/check | Run a check now |
| GET | /monitors/:id/checks?limit=50 | Recent checks |
| GET | /monitors/:id/stats | 24 h uptime %, avg response |
| GET | /incidents?status=open&#124;resolved&monitor=:id | Incidents |
| GET | /dashboard | Summary counts |

Errors always look like `{ "error": { "message": "...", "details": [{ "field": "...", "message": "..." }] } }`.

## Setup & run

**Prerequisites:** Node 18+, and MongoDB running locally (or a MongoDB Atlas URI).

```bash
# 1. Backend
cd server
npm install
cp .env.example .env      # then set MONGO_URI and a long random JWT_SECRET
npm run dev               # API on http://localhost:5000

# 2. Frontend (new terminal)
cd client
npm install
npm run dev               # App on http://localhost:5173 (proxies /api to :5000)
```

Open http://localhost:5173, create an account, and add a monitor such as `https://example.com`.
To see an incident: add a monitor with an expected status the site won't return (e.g. 418), or pause your network, then watch **Incidents**.

## Testing

```bash
cd server
npm test                          # everything
npx jest tests/unit.test.js       # no database needed
```

- `tests/unit.test.js`: incident decision logic, URL/SSRF rules, probe behaviour (up / wrong status / network error / timeout), request guards (401, 400, 404, malformed JSON).
- `tests/api.integration.test.js`: runs against an in-memory MongoDB (downloads a MongoDB binary the first time; needs internet). Covers auth, validation, CRUD + cascade delete, per-user data isolation, invalid ids, the full **up → down → still down → up** incident lifecycle (exactly one incident), stats, and the scheduler picking only due monitors. The HTTP client is replaced by a controllable fake so outages can be simulated deterministically.

## Known limitations

- The scheduler runs inside the API process: fine for one instance, but several instances would double-check monitors (would need a job queue or a distributed lock).
- SSRF protection checks the hostname only; it does not resolve DNS, so a public name that points to a private IP is not blocked.
- A single failed check opens an incident (no "N consecutive failures" threshold), so flaky sites can produce noisy incidents.
- No email/Slack alerts; incidents are visible in the UI only.
- The JWT is kept in `localStorage` (simple, but exposed to XSS); an httpOnly cookie would be stronger.
- No rate limiting on the auth endpoints.
- The dashboard polls every 15 s rather than using WebSockets.

## AI development experience (Code0)

> **TODO before submitting. Replace this whole section with your real experience.**
> The brief asks for 3–5 activities, what Code0 did, what *you* independently verified, and the outcome. Reviewers will check these against your answers in the follow-up, so write only what actually happened.

Overall approach: _(2–3 sentences: how you used Code0 across the project)_

| # | Task | What I asked Code0 | How it helped | What I verified myself | Outcome |
|---|------|--------------------|---------------|------------------------|---------|
| 1 | _e.g. Understanding the codebase_ | | | | |
| 2 | _e.g. API / validation_ | | | | |
| 3 | _e.g. Debugging_ | | | | |
| 4 | _e.g. Writing tests_ | | | | |
| 5 | _optional_ | | | | |

## Screenshots

_Add screenshots or a short demo link here: login, dashboard (with an incident open), monitor detail chart, incidents page._
