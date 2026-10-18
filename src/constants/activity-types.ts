/**
 * Activity options for "Choose Workout" screen.
 * Maps app workout variants to backend ActivityType.
 */
export const ACTIVITY_OPTIONS = [
  { workoutId: 'walking', type: 'walking' as const, name: 'Walking', description: 'Steady walk', showMap: true },
  { workoutId: 'running', type: 'running' as const, name: 'Running', description: 'Run workout', showMap: true },
  { workoutId: 'jogging', type: 'jogging' as const, name: 'Jogging', description: 'Light run', showMap: true },
  { workoutId: 'cycling', type: 'cycling' as const, name: 'Cycling', description: 'Bike workout', showMap: true },
  {
    workoutId: 'gymWorkout',
    type: 'gym' as const,
    name: 'Gym Workout',
    description: 'Strength, HIIT, yoga, and indoor training',
    showMap: false,
  },
];

/** Muscle / session focus options for MoveGym (client may send these as muscleGroup). */
export const GYM_MUSCLE_GROUPS = [
  'chest',
  'back',
  'legs',
  'shoulders',
  'arms',
  'core',
  'full_body',
  'cardio',
  'hiit',
  'yoga',
  'crossfit',
  'custom',
] as const;
