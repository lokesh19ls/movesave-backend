# MoveSave AI — Flutter API Contract

Base URL: `http://movesave2.eu-north-1.elasticbeanstalk.com`  
Auth: `Authorization: Bearer <JWT>` on all routes below.

## Prerequisites (server)

```bash
GEMINI_API_KEY=your_key          # never in the app
npm install @google/generative-ai
npx prisma db push               # or run prisma/sql/schema.sql + chat_schema.sql
```

---

## 1. AI Coach Dashboard

| Method | Path | Body |
|--------|------|------|
| GET | `/ai/coach/dashboard` | — |
| POST | `/ai/coach/refresh` | `{ "force": false }` |

**Refresh:** Returns `429` with `{ "message": "...", "retryAfterMs": number }` if regenerated within ~5 minutes and `force` is not `true`.

**Response (`CoachDashboard`):**

```json
{
  "sections": {
    "dailyInsights": ["..."],
    "weeklySummary": {
      "stats": [{ "label": "Distance", "value": "24.3 km" }],
      "narrative": "..."
    },
    "coachingRecommendations": ["..."],
    "streakAnalysis": ["..."],
    "ecoIntelligence": ["..."],
    "smartWorkoutRecommendations": ["..."],
    "behaviorAnalysis": ["..."]
  },
  "analytics": { },
  "generatedAt": "2026-05-25T10:00:00.000Z",
  "expiresAt": "2026-05-25T22:00:00.000Z",
  "source": "gemini",
  "cached": true,
  "geminiEnabled": true,
  "postWorkoutInsight": {
    "headline": "...",
    "insight": "...",
    "ecoNote": null,
    "generatedAt": "..."
  }
}
```

Analytics are computed **server-side** from stored workouts. Cache TTL ~12h.

---

## 2. AI Chat (session-based)

| Method | Path | Body / query |
|--------|------|--------------|
| GET | `/ai/chat/suggestions` | `?personality=supportive` |
| POST | `/ai/chat/sessions` | `{ "personality": "eco_mentor", "goal": "optional" }` |
| GET | `/ai/chat/sessions` | — |
| GET | `/ai/chat/sessions/:id/messages` | — |
| POST | `/ai/chat/sessions/:id/messages` | `{ "message": "...", "stream": false }` |
| DELETE | `/ai/chat/sessions/:id` | — |

### Personality ids (app → backend)

`supportive` | `intense_trainer` | `calm_recovery` | `eco_mentor` | `motivational`  
(Legacy short ids `intense`, `calm`, `eco` are normalized server-side.)

### Create session response

```json
{
  "session": { "id": "...", "personality": "...", "title": "...", "updatedAt": "..." },
  "messages": [{ "id": "", "role": "assistant", "message": "", "sessionId": "", "createdAt": "" }],
  "welcomeMessage": { }
}
```

### List sessions

```json
{ "sessions": [{ "id": "", "title": "", "personality": "", "updatedAt": "" }] }
```

### Get messages

```json
{ "messages": [{ "id": "", "role": "user|assistant", "message": "", "sessionId": "", "createdAt": "" }] }
```

### Send message (non-stream)

```json
{
  "userMessage": { "id": "", "role": "user", "message": "", "sessionId": "", "createdAt": "" },
  "assistantMessage": { "id": "", "role": "assistant", "message": "", "sessionId": "", "createdAt": "" },
  "suggestions": ["..."],
  "source": "gemini"
}
```

### SSE (`stream: true`)

```
event: chunk
data: {"text":"partial..."}

event: done
data: {"userMessage":{},"assistantMessage":{},"suggestions":[],"source":"gemini"}

event: error
data: {"message":"...","status":400}
```

Backend injects workout analytics into the system prompt automatically — the app does **not** send analytics in chat.

---

## Implementation map

| Service file | Role |
|--------------|------|
| `ai-coaching.service.ts` | Dashboard generate + cache + refresh cooldown |
| `ai-analytics.service.ts` | Server-side workout analytics |
| `ai-chat.service.ts` | Sessions, messages, orchestration |
| `ai-chat-reply.service.ts` | Intent routing + Gemini + history fix |
| `ai-chat-prompts.ts` | `buildChatSystemPrompt(analytics, personality, message)` |
| `lib/gemini.ts` | `@google/generative-ai` SDK |
