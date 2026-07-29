/** Parse env duration: seconds number, or suffix d/h/m/s (e.g. 7d, 24h, 604800). */
export function parseDurationSeconds(raw: string | undefined, fallbackSeconds: number): number {
  if (!raw?.trim()) return fallbackSeconds;
  const value = raw.trim();
  const match = value.match(/^(\d+(?:\.\d+)?)([dhms])?$/i);
  if (!match) {
    const n = parseInt(value, 10);
    return Number.isFinite(n) && n > 0 ? n : fallbackSeconds;
  }
  const amount = parseFloat(match[1]);
  const unit = (match[2] ?? 's').toLowerCase();
  const multipliers: Record<string, number> = { d: 86400, h: 3600, m: 60, s: 1 };
  const seconds = Math.round(amount * multipliers[unit]);
  return seconds > 0 ? seconds : fallbackSeconds;
}
