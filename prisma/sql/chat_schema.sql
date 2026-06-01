-- MoveSave AI Chat sessions + messages (mirrors Prisma ChatSession / ChatMessage)
-- Run on PostgreSQL if not using `npx prisma db push`

CREATE TABLE IF NOT EXISTS "ChatSession" (
  "id"          TEXT NOT NULL PRIMARY KEY,
  "userId"      TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "personality" TEXT NOT NULL DEFAULT 'supportive',
  "goal"        TEXT,
  "title"       TEXT,
  "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS "ChatSession_userId_updatedAt_idx"
  ON "ChatSession"("userId", "updatedAt");

CREATE TABLE IF NOT EXISTS "ChatMessage" (
  "id"        TEXT NOT NULL PRIMARY KEY,
  "userId"    TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "sessionId" TEXT NOT NULL REFERENCES "ChatSession"("id") ON DELETE CASCADE,
  "role"      TEXT NOT NULL,
  "message"   TEXT NOT NULL,
  "metadata"  JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS "ChatMessage_sessionId_createdAt_idx"
  ON "ChatMessage"("sessionId", "createdAt");
CREATE INDEX IF NOT EXISTS "ChatMessage_userId_createdAt_idx"
  ON "ChatMessage"("userId", "createdAt");
