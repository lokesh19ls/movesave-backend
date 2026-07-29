export const serverStartedAt = new Date();

export function getServerUptimeSeconds(): number {
  return Math.floor((Date.now() - serverStartedAt.getTime()) / 1000);
}
