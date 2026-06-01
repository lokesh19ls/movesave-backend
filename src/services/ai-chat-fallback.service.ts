import type { AiCoachContext } from './ai-context-engine.service';
import { detectChatIntent, type ChatIntent } from './ai-chat-intent.service';

/** Intent-specific offline replies when Gemini is unavailable. */
function buildIntentFallback(intent: ChatIntent, userMessage: string, ctx: AiCoachContext): string {
  const c = ctx.currencySymbol;
  const lower = userMessage.toLowerCase();

  switch (intent) {
    case 'weather': {
      if (ctx.recentWeatherSummary) {
        return `From your **last tracked workout**, conditions were: **${ctx.recentWeatherSummary}**. MoveSave doesn't stream live weather in chat yet — start an outdoor workout to refresh GPS weather. For **${ctx.preferredWorkoutTime}** sessions, **${ctx.favoriteWorkout}** is your usual pattern.`;
      }
      return `I don't have recent workout weather yet. Log an outdoor session with weather enabled, then I can advise on temperature and conditions for **${ctx.favoriteWorkout}**.`;
    }
    case 'workout_recommendation':
      return `For your question about workouts: try **${ctx.favoriteWorkout}** (~${ctx.avgActiveDurationMin} min) in the **${ctx.preferredWorkoutTime}**. Recovery **${ctx.recoveryScore}/100**, fatigue **${ctx.fatigueTrend}**.`;
    case 'today_plan':
      return `**Today's plan:**\n• Warm-up: 8 min easy ${ctx.favoriteWorkout}\n• Main: ${Math.max(20, ctx.avgActiveDurationMin)} min moderate effort\n• Cool-down: 5 min walk\nRecovery **${ctx.recoveryScore}/100** | ${ctx.recentWeatherSummary ?? 'Log outdoor workout for weather'}`;
    case 'pattern_analysis':
      return `**Your patterns:** Mostly **${ctx.preferredWorkoutTime}** training, top activity **${ctx.favoriteWorkout}**, consistency **${ctx.consistencyScore}/100** (${ctx.consistencyTrend}), **${ctx.weeklyWorkouts}** sessions/week, **${ctx.activeDaysThisWeek}** active days.`;
    case 'pace': {
      const pace = ctx.paceImprovementPercent;
      return pace != null
        ? `Pace: **${pace > 0 ? '+' : ''}${pace}%** vs last week, avg **${ctx.avgPaceMinPerKm ?? '—'} min/km**. Fatigue **${ctx.fatigueTrend}**.`
        : `Avg pace **${ctx.avgPaceMinPerKm ?? '—'} min/km**; **${ctx.weeklyWorkouts}** sessions this week. Recovery **${ctx.recoveryScore}/100**.`;
    }
    case 'recovery':
      return `Recovery **${ctx.recoveryScore}/100**, fatigue **${ctx.fatigueTrend}**. ${ctx.intenseWorkoutYesterday ? 'Take it easier today after yesterday.' : 'Moderate training is fine today.'}`;
    case 'endurance':
      return `Endurance: **${ctx.favoriteWorkout}** ~**${ctx.avgActiveDurationMin} min**/session, **${ctx.weeklyDistanceKm} km** this week. Add **10–15%** duration weekly.`;
    case 'consistency':
      return `**${ctx.streakDays}-day** streak, consistency **${ctx.consistencyScore}/100** (${ctx.consistencyTrend}). **${ctx.activeDaysThisWeek}** active days this week.`;
    case 'eco':
      return `CO₂: **${ctx.weeklyCo2SavedKg} kg** this week, **${ctx.monthlyCo2SavedKg} kg** this month (~**${ctx.co2OffsetCarKmEquivalent} km** car offset).`;
    case 'nutrition_weight':
      return `**${ctx.weeklyCalories} kcal** burned this week. Sustainable progress = consistency (**${ctx.consistencyScore}/100**), not extreme restriction.`;
    case 'money_saved':
      return `Saved **${c}${ctx.weeklyMoneySaved}** this week, **${c}${ctx.monthlyMoneySaved}** this month via active transport.`;
    case 'clarification':
      if (/weather/i.test(lower)) return buildIntentFallback('weather', userMessage, ctx);
      return buildUniversalFallback(userMessage, ctx);
    default:
      return buildUniversalFallback(userMessage, ctx);
  }
}

type TopicKey =
  | 'weather'
  | 'workout'
  | 'recovery'
  | 'pace'
  | 'endurance'
  | 'consistency'
  | 'eco'
  | 'money'
  | 'calories'
  | 'steps'
  | 'challenge'
  | 'walking'
  | 'running'
  | 'cycling';

const TOPIC_PATTERNS: { key: TopicKey; patterns: RegExp[] }[] = [
  { key: 'weather', patterns: [/\bweather\b/i, /\btemp/i, /\brain\b/i, /\bhot\b/i, /\bcold\b/i] },
  { key: 'workout', patterns: [/\bworkout\b/i, /\bexercise\b/i, /\bsuggest\b/i, /\btrain/i, /\bshould i\b/i] },
  { key: 'recovery', patterns: [/\brecover/i, /\brest\b/i, /\bfatigue\b/i, /\bsore\b/i, /\btired\b/i] },
  { key: 'pace', patterns: [/\bpace\b/i, /\bspeed\b/i, /\bslow/i, /\bfast/i] },
  { key: 'endurance', patterns: [/\bendurance\b/i, /\bstamina\b/i, /\blonger\b/i] },
  { key: 'consistency', patterns: [/\bconsistency\b/i, /\bstreak\b/i, /\bhabit\b/i, /\boften\b/i] },
  { key: 'eco', patterns: [/\bco2\b/i, /\bcarbon\b/i, /\beco\b/i, /\benvironment/i] },
  { key: 'money', patterns: [/\bmoney\b/i, /\bsaved\b/i, /\brupee\b/i, /₹/] },
  { key: 'calories', patterns: [/\bcalorie/i, /\bburn/i, /\bweight\b/i, /\bdiet\b/i, /\blose\b/i] },
  { key: 'steps', patterns: [/\bsteps\b/i, /\bwalk/i] },
  { key: 'walking', patterns: [/\bwalking\b/i] },
  { key: 'running', patterns: [/\brunning\b/i, /\bjog/i] },
  { key: 'cycling', patterns: [/\bcycl/i, /\bbike\b/i] },
  { key: 'challenge', patterns: [/\bchallenge\b/i, /\bgoal\b/i, /\btarget\b/i] },
];

function scoreTopics(message: string): TopicKey[] {
  const scores = new Map<TopicKey, number>();
  for (const { key, patterns } of TOPIC_PATTERNS) {
    let s = 0;
    for (const p of patterns) {
      if (p.test(message)) s += 1;
    }
    if (s > 0) scores.set(key, s);
  }
  return [...scores.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([k]) => k);
}

function paragraphForTopic(topic: TopicKey, ctx: AiCoachContext): string {
  const c = ctx.currencySymbol;
  switch (topic) {
    case 'weather':
      return ctx.recentWeatherSummary
        ? `**Weather:** Last logged conditions — **${ctx.recentWeatherSummary}**. For live weather, start an outdoor workout.`
        : `**Weather:** No recent workout weather on file — enable weather on your next outdoor session.`;
    case 'workout':
      return `**Workout:** **${ctx.favoriteWorkout}** fits your **${ctx.preferredWorkoutTime}** pattern. Recovery **${ctx.recoveryScore}/100**, try **${ctx.avgActiveDurationMin} min** moderate effort.`;
    case 'recovery':
      return `**Recovery:** Score **${ctx.recoveryScore}/100**, fatigue **${ctx.fatigueTrend}**${ctx.intenseWorkoutYesterday ? ' (yesterday was harder)' : ''}.`;
    case 'pace':
      return `**Pace:** ${ctx.avgPaceMinPerKm != null ? `**${ctx.avgPaceMinPerKm} min/km** avg` : 'Not enough pace data'}${ctx.paceImprovementPercent != null ? `, **${ctx.paceImprovementPercent > 0 ? '+' : ''}${ctx.paceImprovementPercent}%** vs last week` : ''}.`;
    case 'endurance':
      return `**Endurance:** **${ctx.weeklyDistanceKm} km** this week, sessions ~**${ctx.avgActiveDurationMin} min**. Increase duration **10–15%** weekly.`;
    case 'consistency':
      return `**Consistency:** **${ctx.streakDays}-day** streak, score **${ctx.consistencyScore}/100** (${ctx.consistencyTrend}), **${ctx.activeDaysThisWeek}** active days.`;
    case 'eco':
      return `**Eco:** **${ctx.weeklyCo2SavedKg} kg CO₂** saved this week, **${ctx.monthlyCo2SavedKg} kg** this month.`;
    case 'money':
      return `**Savings:** **${c}${ctx.weeklyMoneySaved}** this week, **${c}${ctx.monthlyMoneySaved}** this month.`;
    case 'calories':
      return `**Calories:** **${ctx.weeklyCalories} kcal** burned across **${ctx.weeklyWorkouts}** workouts this week.`;
    case 'steps':
      return `**Steps:** **${ctx.weeklySteps.toLocaleString()}** this week with **${ctx.weeklyDistanceKm} km** total distance.`;
    case 'walking':
    case 'running':
    case 'cycling':
      return `**${topic}:** ${ctx.workoutTypeBreakdown[topic] ?? 0} sessions recently; favorite activity overall is **${ctx.favoriteWorkout}**.`;
    case 'challenge':
      return ctx.activeChallenges.length > 0
        ? `**Challenges:** ${ctx.activeChallenges.map((ch) => `${ch.title} (${ch.progressPercent}%)`).join('; ')}.`
        : `**Challenges:** Join a monthly challenge in the app to track distance or savings goals.`;
    default:
      return '';
  }
}

/** Answers ANY question using scored topics + full profile — never the generic intro. */
export function buildUniversalFallback(userMessage: string, ctx: AiCoachContext): string {
  const trimmed = userMessage.trim();
  const topics = scoreTopics(trimmed);

  const lines: string[] = [`**Re: "${trimmed.slice(0, 120)}${trimmed.length > 120 ? '…' : ''}"**\n`];

  if (topics.length > 0) {
    for (const t of topics.slice(0, 4)) {
      const p = paragraphForTopic(t, ctx);
      if (p) lines.push(p);
    }
  } else {
    lines.push(
      `**Your snapshot:** **${ctx.weeklyDistanceKm} km**, **${ctx.weeklyWorkouts}** workouts, **${ctx.streakDays}-day** streak, top activity **${ctx.favoriteWorkout}**, mostly **${ctx.preferredWorkoutTime}**. Recovery **${ctx.recoveryScore}/100**.`
    );
  }

  if (ctx.goal) {
    lines.push(`**Your goal:** ${ctx.goal} — progress indicator **${ctx.goalProgress}/100**.`);
  }

  lines.push(
    `**Tip:** Ask specifically about weather, today's plan, recovery, pace, CO₂, calories, or challenges for deeper coaching.`
  );

  return lines.join('\n\n');
}

/** Best available reply when Gemini is down — intent-specific or universal. */
export function buildSmartFallback(
  userMessage: string,
  ctx: AiCoachContext,
  history: { role: string; message: string }[] = []
): string {
  const { intent, confidence } = detectChatIntent(userMessage, history);
  if (confidence === 'high' && intent !== 'general') {
    return buildIntentFallback(intent, userMessage, ctx);
  }
  const topics = scoreTopics(userMessage);
  if (topics.length > 0) {
    return buildUniversalFallback(userMessage, ctx);
  }
  if (intent !== 'general') {
    return buildIntentFallback(intent, userMessage, ctx);
  }
  return buildUniversalFallback(userMessage, ctx);
}

export function buildWelcomeMessage(ctx: AiCoachContext): string {
  return `Hi **${ctx.userName}** — I'm your MoveSave AI Coach. I see **${ctx.weeklyDistanceKm} km** and **${ctx.weeklyWorkouts}** workouts this week. Ask me **anything** about workouts, weather, recovery, pace, calories, CO₂, money saved, or your habits.`;
}

// Re-export for tests
export { buildIntentFallback };
