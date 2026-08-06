# SmartHire AI — Backend API Documentation

Base URL: `http://localhost:3001/api`

## Authentication

All protected endpoints require a JWT token sent via:
- `Authorization: Bearer <token>` header, OR
- `access_token` cookie (set automatically on login/register)

---

## Endpoints

### POST /auth/register
Register a new user with email + password.

**Request body:**
```json
{
  "name": "Jane Doe",
  "email": "jane@example.com",
  "password": "secret123",
  "role": "CANDIDATE"
}
```
`role` is optional (defaults to `CANDIDATE`). Must be `CANDIDATE`, `RECRUITER`, or `ADMIN`.

**Response (201):**
```json
{
  "success": true,
  "user": { "id": 1, "name": "Jane Doe", "email": "jane@example.com", "role": "CANDIDATE", "provider": "LOCAL" },
  "token": "eyJhbGci..."
}
```

**Errors:**
- `400` — Validation failed (missing fields, short password)
- `409` — Email already exists

---

### POST /auth/login
Login with email + password.

**Request body:**
```json
{
  "email": "jane@example.com",
  "password": "secret123"
}
```

**Response (200):**
```json
{
  "success": true,
  "user": { "id": 1, "name": "Jane Doe", "email": "jane@example.com", "role": "CANDIDATE", "provider": "LOCAL" },
  "token": "eyJhbGci..."
}
```

**Errors:**
- `400` — Validation failed
- `401` — Invalid email or password

---

### GET /auth/google
Starts Google OAuth 2.0 flow. Redirects to Google's consent screen.

### GET /auth/google/callback
Google OAuth callback. On success, redirects to the frontend with token + user info as URL query parameters:
```
http://localhost:5173/index.html?token=...&userId=1&name=Jane&role=CANDIDATE
```
On failure, redirects to `http://localhost:5173/index.html?auth=error`

---

### GET /auth/me
Returns the currently authenticated user.

**Headers:** `Authorization: Bearer <token>`

**Response (200):**
```json
{
  "success": true,
  "user": { "id": 1, "name": "Jane Doe", "email": "jane@example.com", "role": "CANDIDATE", "provider": "LOCAL" }
}
```

---

### POST /auth/logout
Clears the `access_token` cookie.

**Response (200):**
```json
{ "success": true, "message": "Logged out successfully." }
```

---

### GET /profile
Returns the authenticated user's profile.

**Headers:** `Authorization: Bearer <token>`

**Response (200):**
```json
{
  "success": true,
  "user": { "id": 1, "name": "Jane Doe", "email": "jane@example.com", "role": "CANDIDATE", "provider": "LOCAL", "createdAt": "2026-08-02T...", "updatedAt": "2026-08-02T..." }
}
```

---

### PUT /profile
Updates the authenticated user's profile. **Role cannot be changed.**

**Headers:** `Authorization: Bearer <token>`

**Request body (all fields optional):**
```json
{
  "name": "Jane Smith",
  "email": "jane.smith@example.com"
}
```

**Response (200):**
```json
{
  "success": true,
  "user": { "id": 1, "name": "Jane Smith", "email": "jane.smith@example.com", "role": "CANDIDATE", "provider": "LOCAL" }
}
```

**Errors:**
- `400` — Validation failed or attempted role change
- `409` — Email already in use by another account

---

### GET /health
Health check. No auth required.

**Response (200):**
```json
{ "success": true, "message": "SmartHire AI API is running." }
```

---

## Role-Based Access

| Role | Dashboard | Access |
|------|-----------|--------|
| CANDIDATE | candidate.html | Own profile |
| RECRUITER | recruiter.html | Own profile |
| ADMIN | admin.html | Own profile |

All authenticated users can access `GET /profile` and `PUT /profile`. The `authorize()` middleware is available for future endpoints that need role-specific access control.

## JWT Token Structure

```json
{
  "id": 1,
  "email": "jane@example.com",
  "role": "CANDIDATE",
  "iat": 1785685991,
  "exp": 1786290791
}
```
Tokens expire after 7 days (configurable via `JWT_EXPIRES_IN`).
