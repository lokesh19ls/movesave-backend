/**
 * Calculation constants for activity metrics.
 * Used by Flutter app - keep in sync for consistent calculations.
 */

export const CALORIES_PER_KM = {
  walking: 50,
  running: 80,
  cycling: 30,
} as const;

// Default values - can be overridden per user/vehicle
export const DEFAULT_VEHICLE_COST_PER_KM = 0.15; // €/km
export const DEFAULT_CO2_PER_KM = 0.12; // kg CO₂/km (typical car)
