export type ChatIntent =
  | 'clarification'
  | 'weather'
  | 'today_plan'
  | 'pattern_analysis'
  | 'workout_recommendation'
  | 'recovery'
  | 'endurance'
  | 'pace'
  | 'consistency'
  | 'eco'
  | 'nutrition_weight'
  | 'money_saved'
  | 'general';

export interface IntentDetectionResult {
  intent: ChatIntent;
  confidence: 'high' | 'medium' | 'low';
}

type HistoryTurn = { role: string; message: string };

const RULES: { intent: ChatIntent; patterns: RegExp[] }[] = [
  {
    intent: 'clarification',
    patterns: [
      /\bi asked\b/i,
      /\bnot what i\b/i,
      /\bwrong answer\b/i,
      /\byou didn'?t answer\b/i,
      /\bthat doesn'?t answer\b/i,
      /\bi said\b.*\bweather\b/i,
    ],
  },
  {
    intent: 'weather',
    patterns: [
      /\bweather\b/i,
      /\btemperature\b/i,
      /\bforecast\b/i,
      /\brain\b/i,
      /\b(hot|cold|humid)\b/i,
      /\bwhat.?s the weather\b/i,
    ],
  },
  {
    intent: 'pattern_analysis',
    patterns: [
      /\banaly[sz]e\b/i,
      /\bpattern\b/i,
      /\bbreakdown\b/i,
      /\bmy (habits|behavior|trends)\b/i,
      /\bhow am i doing\b/i,
    ],
  },
  {
    intent: 'today_plan',
    patterns: [
      /\btoday.?s plan\b/i,
      /\bplan for today\b/i,
      /\bdaily plan\b/i,
      /\bwhat should i do today\b/i,
      /\bgive.*today\b/i,
    ],
  },
  {
    intent: 'pace',
    patterns: [/\bpace\b/i, /\bslower\b/i, /\bfaster\b/i, /\bspeed\b/i, /\bmin\/km\b/i],
  },
  {
    intent: 'recovery',
    patterns: [
      /\brecover/i,
      /\brest day\b/i,
      /\bfatigue\b/i,
      /\bovertrain/i,
      /\btomorrow\b/i,
      /\bsore\b/i,
    ],
  },
  {
    intent: 'endurance',
    patterns: [/\bendurance\b/i, /\bstamina\b/i, /\blong run\b/i, /\blong ride\b/i],
  },
  {
    intent: 'consistency',
    patterns: [/\bconsistency\b/i, /\bstreak\b/i, /\bhabit\b/i, /\badherence\b/i],
  },
  {
    intent: 'eco',
    patterns: [/\bco2\b/i, /\bcarbon\b/i, /\beco\b/i, /\benvironment/i, /\bemission/i],
  },
  {
    intent: 'money_saved',
    patterns: [/\bmoney\b/i, /\bsaved\b/i, /\brupee\b/i, /₹/],
  },
  {
    intent: 'nutrition_weight',
    patterns: [/\bcalorie/i, /\bweight\b/i, /\blose weight\b/i, /\bdiet\b/i, /\bburn\b/i],
  },
  {
    intent: 'workout_recommendation',
    patterns: [
      /\bsuggest\b/i,
      /\brecommend\b/i,
      /\bwhat (workout|exercise)\b/i,
      /\bsome exercise\b/i,
      /\bshould i (walk|run|cycle|jog)\b/i,
    ],
  },
];

/** Rule-based intent router — fast, deterministic, runs before Gemini. */
export function detectChatIntent(
  message: string,
  history: HistoryTurn[] = []
): IntentDetectionResult {
  const text = message.trim();
  const lower = text.toLowerCase();

  const lastUser = [...history].reverse().find((h) => h.role === 'user');
  const lastAssistant = [...history].reverse().find((h) => h.role === 'assistant');

  if (
    /\b(yes|no|ok|okay|thanks|thank you)\b/i.test(lower) &&
    lower.length < 40 &&
    lastAssistant
  ) {
    return { intent: 'general', confidence: 'low' };
  }

  for (const rule of RULES) {
    if (rule.patterns.some((p) => p.test(text))) {
      if (rule.intent === 'clarification' && lastUser && /weather/i.test(lastUser.message)) {
        return { intent: 'weather', confidence: 'high' };
      }
      return { intent: rule.intent, confidence: 'high' };
    }
  }

  if (/^(hi|hello|hey)\b/i.test(lower)) {
    return { intent: 'general', confidence: 'medium' };
  }

  return { intent: 'general', confidence: 'low' };
}
