/**
 * Activity options for "Choose Workout" screen.
 * Maps app workout variants to backend ActivityType.
 */
export const ACTIVITY_OPTIONS = [
  { workoutId: 'freeRun', type: 'running' as const, name: 'Free Run', description: 'Your pace, your route' },
  { workoutId: 'easyRun', type: 'running' as const, name: 'Easy Run', description: 'Zone 2 • 30m' },
  { workoutId: 'tempo', type: 'running' as const, name: 'Tempo', description: 'High Intensity' },
  { workoutId: 'intervals', type: 'running' as const, name: 'Intervals', description: '400m Reps' },
  { workoutId: 'hills', type: 'hiking' as const, name: 'Hills', description: 'Elevation Gain' },
  { workoutId: 'walking', type: 'walking' as const, name: 'Walking', description: 'Moderate pace' },
  { workoutId: 'cycling', type: 'cycling' as const, name: 'Cycling', description: 'Moderate' },
];
