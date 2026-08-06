# SmartHire AI

AI-powered interview preparation platform with role-based dashboards for Candidates, Recruiters, and Admins.

## Tech Stack

- **Frontend:** Vite (vanilla JS, HTML, CSS)
- **Backend:** Node.js + Express
- **Database:** PostgreSQL (Supabase)
- **ORM:** Prisma
- **Auth:** JWT + BCrypt + Google OAuth 2.0 (Passport.js)

## Project Structure

```
project/
├── index.html              # Landing page with login/register modal
├── candidate.html          # Candidate dashboard
├── recruiter.html          # Recruiter dashboard
├── admin.html              # Admin dashboard
├── script.js               # Shared frontend JS (all pages)
├── style.css               # Shared styles
├── vite.config.js          # Vite config with /api proxy to backend
├── .env                    # Frontend env (VITE_SUPABASE_*)
│
└── backend/                # Express + Prisma backend
    ├── package.json
    ├── .env                # Backend env (DATABASE_URL, JWT_SECRET, Google creds)
    ├── .env.example        # Template — copy to .env and fill in
    ├── API_DOCS.md         # Full API documentation
    ├── prisma/
    │   └── schema.prisma   # Prisma schema (User model → users table)
    └── src/
        ├── server.js               # Express app entry point
        ├── config/
        │   ├── index.js            # Env config
        │   ├── prisma.js           # Prisma client singleton
        │   └── passport.js         # Google OAuth strategy
        ├── controllers/
        │   ├── authController.js   # Register, login, me, logout
        │   └── profileController.js # GET/PUT profile
        ├── routes/
        │   ├── authRoutes.js       # /api/auth/*
        │   └── profileRoutes.js    # /api/profile/*
        ├── middleware/
        │   ├── authenticate.js     # JWT verification
        │   ├── authorize.js        # Role-based access control
        │   ├── validate.js         # Express-validator helper
        │   └── errorHandler.js     # Global error handler
        ├── services/
        │   └── authService.js      # Business logic (register, login, Google upsert, profile)
        └── utils/
            ├── jwt.js              # Sign/verify JWT tokens
            ├── password.js         # BCrypt hash/compare
            └── sanitize.js         # Remove password from user object
```

## Running Locally

### Prerequisites
- Node.js 18+
- A Supabase project (or any PostgreSQL database)

### 1. Frontend setup

```bash
npm install
npm run dev
```
The Vite dev server runs on `http://localhost:5173`.

### 2. Backend setup

```bash
cd backend
npm install
```

Copy the env template and fill in your values:
```bash
cp .env.example .env
```

Edit `backend/.env`:
- **DATABASE_URL** — Your Supabase direct connection string. Find it in: Supabase Dashboard → Project Settings → Database → Connection string (URI). Format: `postgresql://postgres:<password>@db.<project-ref>.supabase.co:5432/postgres`
- **JWT_SECRET** — Any long random string
- **GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET** — From [Google Cloud Console](https://console.cloud.google.com/apis/credentials). Set the authorized redirect URI to `http://localhost:3001/api/auth/google/callback`

Generate the Prisma client and push the schema:
```bash
npx prisma generate
npx prisma db push
```

Start the backend:
```bash
npm run dev
```
The Express server runs on `http://localhost:3001`.

### 3. Using the app

1. Open `http://localhost:5173` in your browser
2. Click "Get Started" or "Login"
3. Register a new account (name, email, password, role) or login with an existing one
4. You'll be redirected to your role-based dashboard:
   - **Candidate** → `candidate.html`
   - **Recruiter** → `recruiter.html`
   - **Admin** → `admin.html`
5. You can also click "Continue with Google" for OAuth login

### 4. Google OAuth setup (optional)

1. Go to [Google Cloud Console](https://console.cloud.google.com/apis/credentials)
2. Create an OAuth 2.0 Client ID (Web application)
3. Add authorized redirect URI: `http://localhost:3001/api/auth/google/callback`
4. Copy the Client ID and Secret into `backend/.env`

## API Overview

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| POST | /api/auth/register | No | Register with email + password |
| POST | /api/auth/login | No | Login with email + password |
| GET | /api/auth/google | No | Start Google OAuth flow |
| GET | /api/auth/google/callback | No | Google OAuth callback |
| GET | /api/auth/me | JWT | Get current user |
| POST | /api/auth/logout | No | Clear auth cookie |
| GET | /api/profile | JWT | Get own profile |
| PUT | /api/profile | JWT | Update name/email (no role change) |
| GET | /api/health | No | Health check |

See `backend/API_DOCS.md` for full request/response details.

## Database Schema

```sql
CREATE TABLE users (
  id         serial PRIMARY KEY,
  name       text NOT NULL,
  email      text UNIQUE NOT NULL,
  password   text,           -- BCrypt hash, NULL for Google OAuth users
  role       text DEFAULT 'CANDIDATE',  -- CANDIDATE | RECRUITER | ADMIN
  provider   text DEFAULT 'LOCAL',      -- LOCAL | GOOGLE
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);
```

Passwords are hashed with BCrypt (10 salt rounds). Google OAuth users have `password = NULL` and `provider = 'GOOGLE'`. The `updated_at` column auto-updates via a PostgreSQL trigger.
