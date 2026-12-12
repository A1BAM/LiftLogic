export enum ExerciseId {
  DUMBBELL_CURL = 'DUMBBELL_CURL',
  CHEST_PRESS = 'CHEST_PRESS',
  SHOULDER_PRESS = 'SHOULDER_PRESS',
  LAT_PULLDOWN = 'LAT_PULLDOWN',
  SEATED_ROW = 'SEATED_ROW',
  TRICEP_PUSHDOWN = 'TRICEP_PUSHDOWN',
  CABLE_LATERAL_RAISE = 'CABLE_LATERAL_RAISE'
}

export type DayType = 'PUSH' | 'PULL' | 'LEGS';

export interface ExerciseDef {
  id: string;
  name: string;
  muscleGroup: string;
  defaultWeight: number;
  increment: number;
  targetReps: number;
  dayType: DayType;
  isCustom?: boolean;
  isArchived?: boolean;
  /**
   * Set on the lift you picked for its plan slot. Swapping moves it between
   * the slot's variants so the choice sticks without archiving the other one.
   */
  isSlotChoice?: boolean;
}

export interface WorkoutLog {
  id: string;
  exerciseId: string;
  timestamp: number;
  weight: number;
  reps: number;
  sets: number;
  notes?: string;
}

export interface ProgressionRecommendation {
  weight: number;
  reps: number;
  reason: string;
  /** A planned light session to break a stall. The next session goes back up. */
  deload?: boolean;
}
