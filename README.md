# Rewati Inventory Platform

Rewati is an inventory and approval system for paper/board stock, with two modules:

- **Reels module**: paper reels tracked by weight (kg). It covers master codes, master products, machine-station usage, and approval by a supervisor.
- **Sheets module**: board sheet lots tracked by quantity and dimensions. It covers inward entries, cut/outward entries, adjustments, returns, history, Excel import, and purchase orders.

```
Rewati/
├── backend/    Node.js + Express 5 API (MongoDB via Mongoose)
└── frontend/   React 19 + Vite + Tailwind CSS 4 web app
```

## Requirements

- Node.js 20 or newer
- MongoDB 6 or newer, running as a **replica set**. Stock writes use multi-document transactions, so you need one of these:
  - a local MongoDB install. `npm run db:local` starts a dedicated Rewati instance on port 27018.
  - a MongoDB Atlas cluster, which is always a replica set.

## Setup (Windows PowerShell)

```powershell
cd C:\path\to\Rewati

# 1. Backend
cd backend
npm install
Copy-Item .env.example .env
# Edit .env: set JWT_ACCESS_SECRET, JWT_REFRESH_SECRET (long random strings) and SEED_ADMIN_PASSWORD

# 2. Start Rewati's own MongoDB (local option). Keep this window open.
npm run db:local

# 3. In a second window: create indexes and seed the database
cd C:\path\to\Rewati\backend
npm run db:indexes
npm run seed

# 4. Start the API (http://localhost:5100, docs at http://localhost:5100/docs)
npm run dev

# 5. In a third window: frontend (http://localhost:5174)
cd C:\path\to\Rewati\frontend
npm install
Copy-Item .env.example .env
npm run dev
```

Sign in with `SEED_ADMIN_USERNAME` / `SEED_ADMIN_PASSWORD` from `backend/.env`. To add Supervisors and Operators, open **Users** in the Reels workspace. A new user must change their password at first sign-in.

To generate a JWT secret:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### Using MongoDB Atlas instead of a local instance

Set this in `backend/.env` and skip `npm run db:local`:

```
MONGODB_URI=mongodb+srv://<user>:<password>@<cluster-host>/rewati
MONGODB_DB_NAME=rewati
```

## Scripts

| Where | Command | What it does |
|---|---|---|
| backend | `npm run dev` / `npm start` | Start the API (nodemon / node) |
| backend | `npm run db:local` | Start a dedicated local MongoDB replica set (port 27018, data in `backend/.mongo-data`) |
| backend | `npm run db:indexes` | Sync all collection indexes |
| backend | `npm run seed` | Settings, the Rewati master code list and the admin user (no stock) |
| backend | `npm run seed:admin` | Create only the admin user |
| backend | `npm run db:reset` | **Development only.** Deletes all stock data and recreates the default users `store` (Operator), `mis` (Supervisor) and `admin` with password `Q@123456`. `db:reset-reels` and `db:reset-users` reset only one part. |
| backend | `npm test` | Unit tests (node:test) |
| frontend | `npm run dev` | Vite dev server on port 5174 with an `/api` proxy to port 5100 |
| frontend | `npm run build` | Production build to `frontend/dist` |
| frontend | `npm run lint` | oxlint |

## Configuration

**Backend** (`backend/.env`; see `.env.example` for the full list):
`APP_NAME`, `PORT`, `FRONTEND_URL`, `CORS_ORIGINS`, `MONGODB_URI`, `MONGODB_DB_NAME`, `JWT_*`, `BCRYPT_SALT_ROUNDS`, `COOKIE_*`, `AGING_THRESHOLD_DAYS`, `DIGEST_*`, `SMTP_*`, `EMAIL_FROM`, `SEED_ADMIN_*`, `FIREBASE_SERVICE_ACCOUNT_PATH`.

**Frontend** (`frontend/.env`):
- `VITE_API_URL`: the API base URL. Use `/api/v1` in development; in production use the backend URL.
- `VITE_BRAND_*`: company name, legal name (printed on purchase orders), report name, location line, initials, logo, tagline, and export file prefix. All branding is read in one place: `frontend/src/config/brand.js`.
- `VITE_FIREBASE_*`: optional browser push notifications. If these are empty, push is turned off and the permission prompt is hidden.

The theme colours are Tailwind tokens in `frontend/src/index.css`. The logo is `frontend/public/rewati-logo.svg`.

## Roles

| Role | Can do |
|---|---|
| OPERATOR | Create reels and sheet lots, and record usage. Entries wait for approval. |
| SUPERVISOR | Everything an Operator can do, plus approve or decline entries, approve purchase orders, see master codes and the digest. |
| ADMIN | Everything, plus users, custom fields, settings, the audit log, editing past entries, and viewing voided records. |

## Key calculations

- Reel status is derived from the remaining weight: **REEL** (untouched), **CUT** (partly used), **NILL** (0 kg).
- Reel usage: `used = previous_weight − current_weight_entered`
- Sheet weight (kg): `(deckle_cm × cutting_cm × GSM × quantity) / 10,000,000`, rounded to 2 decimals.
- Sheet balance: inward − cut/outward + returns, or a manual adjustment with a reason.
- Purchase order weight: the sum of the item weights from the same formula.
