export type MuscleTier = 'large' | 'small' | 'modifier_core';

export interface MuscleDefinition {
  id: string;
  name_zh: string;
  name_en: string;
  short_name: string;
  tier: MuscleTier;
  cooldown_hours: number;
  idle_threshold_hours: number;
  default_baseline_kg: number;
  is_deep: boolean;
  svg_zone_id: string | null;
  visual_group?: string;
  visual_group_name?: string;
  is_arm_finisher: boolean;
  requires_arm_synergist: boolean;
  body_region: 'chest' | 'back' | 'shoulders' | 'arms' | 'core' | 'glutes_legs' | 'calves';
  anatomy_note: string;
}

export interface MuscleGradientStops {
  fatigued_0: string;
  low_35: string;
  mid_65: string;
  ready_85: string;
  full_100: string;
  idle_glow: string;
}

export interface ThemeConfig {
  id: string;
  code_name: string;
  name: string;
  tagline: string;
  bg_primary: string;
  bg_surface: string;
  bg_elevated: string;
  text_primary: string;
  text_secondary: string;
  border_subtle: string;
  accent_primary: string;
  accent_secondary: string;
  muscle_gradient: MuscleGradientStops;
}

export interface CharacterDefinition {
  id: string;
  name: string;
  english_name: string;
  tagline: string;
  svg_file: string;
  accent_preview: string;
}

export type EquipmentCategory = '自由重量' | '固定軌跡' | '滑輪';

export interface EquipmentAdjustableField {
  key: string;
  label: string;
  options: string[];
  default_value: string;
  must_match_for_superset: boolean;
}

export interface EquipmentDefinition {
  id: string;
  name: string;
  short_name: string;
  category: EquipmentCategory;
  uses_plates: boolean;
  default_bar_weight_kg?: number;
  adjustable_fields: EquipmentAdjustableField[];
}

export type LoadType = 'external' | 'bodyweight' | 'weighted_bodyweight';
export type DifficultyLevel = '初階' | '中階' | '進階';

export interface ExerciseMuscleWeight {
  muscle_id: string;
  weight: number; // 1.0 = primary, < 1.0 = synergist
}

export interface ExerciseMediaSlots {
  start_image?: string;
  end_image?: string;
  animation?: string;
}

export interface ExerciseDefinition {
  id: string;
  body_part: 'chest' | 'back' | 'shoulders' | 'arms' | 'core' | 'glutes_legs' | 'calves' | 'stretch';
  names: {
    zh: string;
    en: string;
    aliases: string[];
  };
  movement_pattern: string;
  movement_pattern_name: string;
  equipment_id: string;
  default_settings: Record<string, string>;
  muscles: ExerciseMuscleWeight[];
  is_unilateral: boolean;
  load_type: LoadType;
  bodyweight_ratio: number;
  difficulty: DifficultyLevel;
  mind_muscle_cue: string;
  quick_cues: [string, string, string];
  setup: string;
  execution: string;
  breathing: string;
  common_mistakes: string[];
  equipment_nuances: string;
  media: ExerciseMediaSlots;
}

export type WeightUnit = 'kg' | 'lb';
export type EffortRating = 'just_right' | 'had_reserve';

/**
 * Equipment stock level in a gym:
 * 0 = 無, 1 = 稀缺(1台), 2 = 少量(2台), 3 = 充足(3+台)
 */
export type EquipmentStockLevel = 0 | 1 | 2 | 3;

export interface GymProfile {
  id: string;
  name: string;
  note: string;
  equipment_stock: Record<string, EquipmentStockLevel>;
}

export interface WorkoutSetEntry {
  id: string;
  is_warmup: boolean;
  weight: number;
  reps: number;
  completed: boolean;
}

export interface ExerciseLogEntry {
  id: string;
  exercise_id: string;
  unit: WeightUnit;
  equipment_settings: Record<string, string>;
  sets: WorkoutSetEntry[];
  effort: EffortRating;
  total_volume_kg: number;
  superset_group_id?: string;
  completed_at: number;
}

export interface WorkoutSession {
  id: string;
  gym_id: string;
  gym_name: string;
  started_at: number;
  ended_at: number;
  total_volume_kg: number;
  entries: ExerciseLogEntry[];
  muscle_volumes_kg: Record<string, number>;
  muscle_drain_pct: Record<string, number>;
}

export type ExercisePriority = 'high' | 'medium' | 'low';

export interface ExerciseUserPreference {
  exercise_id: string;
  unit: WeightUnit;
  custom_settings: Record<string, string>;
  priority?: ExercisePriority;
  /** @deprecated Migrated to priority === 'low' */
  deprioritized?: boolean;
}

export interface UserSettings {
  theme_id: string;
  character_id: string;
  active_gym_id: string;
  bodyweight_kg: number;
  barbell_weight_kg: number;
  available_plates_kg: number[];
  auto_start_rest_timer: boolean;
}

export interface ActiveExerciseDraft {
  exercise_id: string;
  unit: WeightUnit;
  equipment_settings: Record<string, string>;
  sets: WorkoutSetEntry[];
  effort: EffortRating;
}

export interface ActiveWorkoutState {
  session_id: string;
  gym_id: string;
  started_at: number;
  completed_entries: ExerciseLogEntry[];
  /** Current active mode: single exercise [A] or superset [A, B] */
  active_drafts: ActiveExerciseDraft[];
  active_tab_index: 0 | 1;
  rest_timer_started_at: number | null;
  temporarily_occupied_equipment: string[];
  arm_finisher_unlocked: boolean;
}

export interface AppDataState {
  version: number;
  settings: UserSettings;
  gyms: GymProfile[];
  sessions: WorkoutSession[];
  exercise_prefs: Record<string, ExerciseUserPreference>;
  active_workout: ActiveWorkoutState | null;
}

export interface MuscleRecoveryStatus {
  muscle: MuscleDefinition;
  recovery_pct: number; // 0..100
  hours_to_full: number;
  full_at_timestamp: number | null;
  idle_hours: number;
  is_idle_overdue: boolean;
  is_task_pool_ready: boolean;
  baseline_kg: number;
  baseline_source: 'default' | 'rolling_30d' | 'comeback_85pct';
  rolling_30d_count: number;
  last_trained_at: number | null;
  last_volume_kg: number;
}

export interface SupersetRecommendation {
  id: string;
  exercise_a: ExerciseDefinition;
  exercise_b: ExerciseDefinition;
  equipment: EquipmentDefinition;
  shared_settings: Record<string, string>;
  reason: string;
  score: number;
  covered_muscles: string[];
}

export interface SingleRecommendation {
  exercise: ExerciseDefinition;
  score: number;
  primary_recovery_pct: number;
  covered_muscles: string[];
  priority: ExercisePriority;
  deprioritized: boolean;
  is_arm_finisher: boolean;
  reason_tags: string[];
}
