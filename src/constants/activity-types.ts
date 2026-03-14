/**
 * Activity options for "Choose Workout" screen.
 * Maps app workout variants to backend ActivityType.
 */
export const ACTIVITY_OPTIONS = [
  { workoutId: 'walking', type: 'walking' as const, name: 'Walking', description: 'Steady walk' },
  { workoutId: 'running', type: 'running' as const, name: 'Running', description: 'Run workout' },
  { workoutId: 'jogging', type: 'jogging' as const, name: 'Jogging', description: 'Light run' },
  { workoutId: 'cycling', type: 'cycling' as const, name: 'Cycling', description: 'Bike workout' },
  { workoutId: 'skippingRope', type: 'skippingRope' as const, name: 'Skipping Rope', description: 'Jump rope session' },
  { workoutId: 'stairClimbing', type: 'stairClimbing' as const, name: 'Stair Climbing', description: 'Climb stairs' },
  { workoutId: 'hiking', type: 'hiking' as const, name: 'Hiking', description: 'Trail hike' },
  { workoutId: 'trekking', type: 'trekking' as const, name: 'Trekking', description: 'Long trek' },
  { workoutId: 'fastWalking', type: 'fastWalking' as const, name: 'Fast Walking', description: 'Brisk walk' },
  { workoutId: 'pushUps', type: 'pushUps' as const, name: 'Push-ups', description: 'Bodyweight strength' },
  { workoutId: 'squats', type: 'squats' as const, name: 'Squats', description: 'Lower body strength' },
];
