export const MAX_EMERGENCY_CONTACTS = 5;

export const CHECKIN_INTERVALS = [0, 15, 30, 60] as const;

export const EMERGENCY_RELATIONSHIPS = [
  'mother',
  'father',
  'brother',
  'sister',
  'friend',
  'partner',
  'other',
] as const;

export type EmergencyRelationship = (typeof EMERGENCY_RELATIONSHIPS)[number];

export const SAFETY_WORKOUT_TYPES = ['walking', 'running', 'jogging', 'cycling'] as const;

export function buildEmergencySms(latitude?: number, longitude?: number): string {
  return buildWhatsAppEmergencyMessage(latitude, longitude);
}

/** Pre-filled WhatsApp message — opened by the Flutter app (no server SMS). */
export function buildWhatsAppEmergencyMessage(latitude?: number, longitude?: number): string {
  const locationLine =
    latitude != null && longitude != null
      ? `https://maps.google.com/?q=${latitude},${longitude}`
      : 'Location unavailable';

  const lines = [
    '🚨 EMERGENCY ALERT 🚨',
    '',
    'I may need immediate assistance.',
    '',
    '📍 Location:',
    locationLine,
    '',
    'Please contact me as soon as possible.',
    '',
    '- Sent from MoveSave',
  ];
  return lines.join('\n');
}

export function phoneToWhatsAppId(phone: string): string {
  return phone.replace(/\D/g, '');
}

export function buildWhatsAppUrl(phone: string, message: string): string {
  const id = phoneToWhatsAppId(phone);
  return `https://wa.me/${id}?text=${encodeURIComponent(message)}`;
}

export function buildWorkoutStartedSms(userName: string): string {
  return `${userName} started a workout with MoveSave Safety enabled.`;
}

export function buildWorkoutCompletedSms(userName: string): string {
  return `${userName} completed the workout safely.`;
}

export function buildSosPushBody(): string {
  return 'Emergency Alert! Check MoveSave for details.';
}
