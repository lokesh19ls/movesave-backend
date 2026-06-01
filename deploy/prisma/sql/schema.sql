-- MoveSave AI Coach insights cache (mirrors Prisma AiInsight)
-- Run on PostgreSQL if not using `npx prisma db push`

CREATE TYPE "AiInsightType" AS ENUM (
  'coach_dashboard',
  'daily_insight',
  'weekly_summary',
  'post_workout',
  'coaching_recommendation',
  'streak_analysis',
  'eco_intelligence',
  'behavior_analysis',
  'workout_recommendation'
);

CREATE TABLE IF NOT EXISTS "AiInsight" (
  "id"          TEXT NOT NULL PRIMARY KEY,
  "userId"      TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "type"        "AiInsightType" NOT NULL,
  "insight"     TEXT NOT NULL,
  "metadata"    JSONB,
  "trigger"     TEXT,
  "generatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt"   TIMESTAMP(3) NOT NULL
);

CREATE INDEX IF NOT EXISTS "AiInsight_userId_type_expiresAt_idx"
  ON "AiInsight"("userId", "type", "expiresAt");
CREATE INDEX IF NOT EXISTS "AiInsight_userId_generatedAt_idx"
  ON "AiInsight"("userId", "generatedAt");
