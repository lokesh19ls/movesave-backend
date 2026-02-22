# Move & Save - Backend

Node.js + TypeScript backend for the Move & Save fitness/activity tracking app.

## Setup

```bash
npm install
cp .env.example .env
# Edit .env with your PostgreSQL connection string and JWT_SECRET
npm run db:generate
npm run db:push
npm run db:seed    # Creates demo user (demo@moveandsave.app / demo123) and challenges
npm run dev
```

## API Endpoints

### Auth

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | /auth/register | Create account |
| POST | /auth/login | Login, returns token |
| POST | /auth/logout | Logout (client discards token) |

**POST /auth/register**
```json
{ "email": "user@example.com", "password": "secret123", "name": "John" }
```
Response: `{ "token": "...", "user": { "id", "email", "name", "displayName" } }`

**POST /auth/login**
```json
{ "email": "user@example.com", "password": "secret123" }
```
Response: `{ "token": "...", "user": { "id", "email", "name", "displayName" } }`

---

### Activities

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | /activities/track | Save completed activity (Auth optional; use body userId or Bearer token) |
| GET | /activities/:userId | List user activities |

**POST /activities/track**

Headers: `Authorization: Bearer <token>` (optional; if omitted, include userId in body)

```json
{
  "userId": "optional-if-token-present",
  "type": "walking",
  "distanceKm": 2.5,
  "steps": 3200,
  "durationMin": 25,
  "calories": 125.5,
  "moneySaved": 0.38,
  "co2Saved": 300,
  "startLat": 52.52,
  "startLng": 13.405,
  "endLat": 52.53,
  "endLng": 13.42,
  "weatherTempC": 18.5,
  "weatherCode": 1,
  "weatherDescription": "Mainly clear",
  "notes": "Felt great!",
  "rating": 5
}
```

Activity types: `walking`, `running`, `jogging`, `cycling`, `hiking`, `stairClimbing`, `skippingRope`, `rowing`, `elliptical`, `swimming`

---

### Community

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | /community/leaderboards | Filter: distance \| moneySaved, Period: week \| month |
| GET | /community/challenges | List challenges (optional Auth for isJoined) |
| POST | /community/challenges/:id/join | Join challenge (Auth required) |
| POST | /community/challenges/:id/leave | Leave challenge (Auth required) |
| GET | /community/feed | Friends feed (recent activities) |

**GET /community/leaderboards**  
`?filter=distance|moneySaved&period=week|month&limit=50`

**GET /community/feed**  
`?limit=30`
# movesave-backend
