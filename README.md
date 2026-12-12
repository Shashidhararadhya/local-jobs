# Local Jobs

A multilingual, zero-dependency community marketplace connecting **daily-wage workers** and **local employers** directly with zero middlemen or fees.

Supported languages: **English**, **हिन्दी (Hindi)**, **ಕನ್ನಡ (Kannada)**, **தமிழ் (Tamil)**, and **తెలుగు (Telugu)**.

## Project Structure

```text
community-project/
├── package.json
├── README.md
├── backend/
│   ├── package.json
│   ├── server.js          # HTTP server + static asset serving with security headers
│   ├── seed.json          # Initial sample jobs and worker profiles
│   ├── src/
│   │   ├── config.js      # Environment & domain configuration
│   │   ├── auth.js        # Phone normalization, scrypt + timingSafeEqual, rate limiter
│   │   ├── store.js       # Atomic JSON store, session TTL pruning, data normalization
│   │   └── routes.js      # REST API handlers (/api/*)
│   └── tests/
│       └── api.test.js    # Automated API & security tests (node:test)
└── frontend/
    ├── index.html         # Semantic responsive UI (Home, Find Work, Profile, Hire, Account)
    ├── manifest.webmanifest
    ├── icon.png
    ├── styles/
    │   └── style.css      # Responsive design system & accessible contrast theme
    └── scripts/
        ├── i18n.js        # 5-language translations & domain catalogs
        ├── api.js         # Fetch client, bearer auth, saved bookmarks
        └── app.js         # State management, routing, filtering, UI actions
```

## Quick Start

Requires **Node.js 18+** (no external packages to install):

```bash
npm start
# or
node backend/server.js
```

Then open **http://localhost:3000**.

## Run Tests

```bash
npm test
# or
node --test backend/tests/*.test.js
```

## Key Features

- **Browse & Filter Jobs (`#find`)**: Search by keyword, filter by skill chips, area, start time (`Today`, `Tomorrow`, `This week`), minimum daily pay, and saved bookmarks.
- **Worker Profiles (`#worker`)**: Create or update a single worker profile (upsert by account), add experience notes, and toggle **Available / Busy** status.
- **Employer Hiring & Job Management (`#hire`)**: Post jobs with daily wage, duration, start time, and notes; mark jobs **Open / Filled** or delete them; browse and filter available local workers.
- **Direct Contact**: One-tap **Call**, pre-filled **WhatsApp** message, and **Copy phone number**.
- **Account Roles (`#auth`)**: Choose between **Worker** and **Hiring** roles during sign-up and sign-in, backed by `scrypt` password hashing and `timingSafeEqual` verification.
