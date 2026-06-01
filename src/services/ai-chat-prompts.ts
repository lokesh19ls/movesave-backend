import { personalityToneGuide, type AiCoachContext, type AiPersonality } from './ai-context-engine.service';
import type { ChatIntent } from './ai-chat-intent.service';

const BASE_RULES = `You are MoveSave AI Coach in a live chat inside a fitness + sustainability app.

CRITICAL RULES:
1. Read the user's LATEST message and answer THAT question first — every time.
2. Use their full workout analytics JSON — cite real numbers.
3. If they ask about weather, answer weather. If they ask about plans, give a plan. Never swap topics.
4. Be helpful for ANY fitness, workout, health-habit, sustainability, or app-data question.
5. If data is missing for their question, say what is missing and what they can do in the app.
6. Concise: 2-5 short paragraphs or bullets. Markdown OK (**bold** for metrics).
7. NEVER output a generic intro like "Hi … you logged X km … Ask me about endurance…" unless they ask for a weekly summary.
8. No empty praise ("Great job!", "Keep going!").
9. No medical diagnosis, prescriptions, or dangerous diet advice.`;

export function buildContextSlice(intent: ChatIntent, ctx: AiCoachContext): Record<string, unknown> {
  const common = {
    userName: ctx.userName,
    currencySymbol: ctx.currencySymbol,
    goal: ctx.goal,
  };

  switch (intent) {
    case 'weather':
      return {
        ...common,
        recentWeatherFromLastWorkout: ctx.recentWeatherSummary,
        preferredWorkoutTime: ctx.preferredWorkoutTime,
        favoriteWorkout: ctx.favoriteWorkout,
      };
    case 'workout_recommendation':
    case 'today_plan':
      return {
        ...common,
        favoriteWorkout: ctx.favoriteWorkout,
        preferredWorkoutTime: ctx.preferredWorkoutTime,
        recentWeatherSummary: ctx.recentWeatherSummary,
        recoveryScore: ctx.recoveryScore,
        fatigueTrend: ctx.fatigueTrend,
        weeklyWorkouts: ctx.weeklyWorkouts,
        workoutAdherence: ctx.workoutAdherence,
        caloriesPerKmByType: ctx.caloriesPerKmByType,
        intenseWorkoutYesterday: ctx.intenseWorkoutYesterday,
        avgActiveDurationMin: ctx.avgActiveDurationMin,
      };
    case 'recovery':
      return {
        ...common,
        recoveryScore: ctx.recoveryScore,
        fatigueTrend: ctx.fatigueTrend,
        intenseWorkoutYesterday: ctx.intenseWorkoutYesterday,
        weeklyWorkouts: ctx.weeklyWorkouts,
        daysSinceLastWorkout: ctx.daysSinceLastWorkout,
      };
    case 'pace':
      return {
        ...common,
        avgPaceMinPerKm: ctx.avgPaceMinPerKm,
        paceImprovementPercent: ctx.paceImprovementPercent,
        fatigueTrend: ctx.fatigueTrend,
        weeklyDistanceKm: ctx.weeklyDistanceKm,
      };
    case 'endurance':
      return {
        ...common,
        weeklyDistanceKm: ctx.weeklyDistanceKm,
        avgActiveDurationMin: ctx.avgActiveDurationMin,
        favoriteWorkout: ctx.favoriteWorkout,
      };
    case 'consistency':
      return {
        ...common,
        streakDays: ctx.streakDays,
        consistencyScore: ctx.consistencyScore,
        consistencyTrend: ctx.consistencyTrend,
        activeDaysThisWeek: ctx.activeDaysThisWeek,
        weeklyWorkouts: ctx.weeklyWorkouts,
      };
    case 'eco':
      return {
        ...common,
        weeklyCo2SavedKg: ctx.weeklyCo2SavedKg,
        monthlyCo2SavedKg: ctx.monthlyCo2SavedKg,
        co2OffsetCarKmEquivalent: ctx.co2OffsetCarKmEquivalent,
      };
    case 'money_saved':
      return {
        ...common,
        weeklyMoneySaved: ctx.weeklyMoneySaved,
        monthlyMoneySaved: ctx.monthlyMoneySaved,
      };
    case 'nutrition_weight':
      return {
        ...common,
        weeklyCalories: ctx.weeklyCalories,
        weeklyWorkouts: ctx.weeklyWorkouts,
        consistencyScore: ctx.consistencyScore,
        goal: ctx.goal,
      };
    case 'pattern_analysis':
      return {
        ...common,
        consistencyScore: ctx.consistencyScore,
        habitStability: ctx.habitStability,
        hourDistribution: ctx.hourDistribution,
        workoutTypeBreakdown: ctx.workoutTypeBreakdown,
        consistencyTrend: ctx.consistencyTrend,
        paceImprovementPercent: ctx.paceImprovementPercent,
      };
    default:
      return { ...common };
  }
}

/** Full profile — always sent to Gemini so any question can be answered. */
export function buildFullAnalyticsPayload(ctx: AiCoachContext): Record<string, unknown> {
  return JSON.parse(JSON.stringify(ctx)) as Record<string, unknown>;
}

/** Flutter contract alias — inject analytics + personality into chat system prompt. */
export function buildChatSystemPrompt(
  analytics: AiCoachContext,
  personality: string,
  userMessage: string,
  intent: import('./ai-chat-intent.service').ChatIntent = 'general'
): string {
  return buildIntentSystemPrompt(intent, normalizePersonalityId(personality), analytics, userMessage);
}

function normalizePersonalityId(personality: string): AiPersonality {
  const map: Record<string, AiPersonality> = {
    supportive: 'supportive',
    intense_trainer: 'intense_trainer',
    intense: 'intense_trainer',
    calm_recovery: 'calm_recovery',
    calm: 'calm_recovery',
    eco_mentor: 'eco_mentor',
    eco: 'eco_mentor',
    motivational: 'motivational',
  };
  return map[personality] ?? 'supportive';
}

export function buildIntentSystemPrompt(
  intent: ChatIntent,
  personality: AiPersonality | string,
  ctx: AiCoachContext,
  userMessage: string
): string {
  const personalityId = normalizePersonalityId(String(personality));
  const focus = buildContextSlice(intent, ctx);
  const full = buildFullAnalyticsPayload(ctx);

  const intentInstructions: Record<ChatIntent, string> = {
    weather: `Focus: weather for training. Use recentWeatherSummary; explain live weather needs an active GPS workout if not available.`,
    workout_recommendation: `Focus: recommend a specific workout (type, duration, intensity) now.`,
    today_plan: `Focus: practical plan for TODAY (warm-up, main, cooldown).`,
    pattern_analysis: `Focus: behavior patterns, timing, mix of activities, trends.`,
    recovery: `Focus: recovery, rest, fatigue, tomorrow.`,
    endurance: `Focus: building stamina and duration.`,
    pace: `Focus: pace, speed, why pace changed.`,
    consistency: `Focus: streaks, habits, adherence.`,
    eco: `Focus: CO₂ and environmental impact.`,
    nutrition_weight: `Focus: calories and sustainable weight habits — no extreme diets.`,
    money_saved: `Focus: money saved from active transport.`,
    clarification: `Focus: user is correcting you — re-read history and answer their ORIGINAL question.`,
    general: `Focus: answer their exact question using any relevant data fields below.`,
  };

  return `${BASE_RULES}

PERSONALITY: ${personalityId}
TONE: ${personalityToneGuide(personalityId)}

USER'S CURRENT QUESTION (MUST ANSWER THIS):
"${userMessage.replace(/"/g, "'")}"

GUIDANCE: ${intentInstructions[intent]}

PRIORITY METRICS FOR THIS MESSAGE:
${JSON.stringify(focus, null, 2)}

COMPLETE USER ANALYTICS (use any field as needed):
${JSON.stringify(full, null, 2)}`;
}
