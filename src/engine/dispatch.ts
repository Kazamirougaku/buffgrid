import { EQUIPMENT_MAP, EXERCISES, EXERCISE_MAP, MUSCLE_MAP } from '../data/registry';
import type {
  ActiveExerciseDraft,
  EquipmentDefinition,
  ExerciseDefinition,
  ExerciseLogEntry,
  ExercisePriority,
  ExerciseUserPreference,
  GymProfile,
  MuscleRecoveryStatus,
  SingleRecommendation,
  SupersetRecommendation,
  WeightUnit,
  WorkoutSession,
  WorkoutSetEntry,
} from '../types/domain';
import { convertWeightBetweenUnits, fromKg, roundHalf } from './units';

export interface TaskPoolSummary {
  main_ready: MuscleRecoveryStatus[];
  large_ready: MuscleRecoveryStatus[];
  aux_core_ready: MuscleRecoveryStatus[];
  arm_finisher_ready: MuscleRecoveryStatus[];
  arm_finisher_auto_unlocked: boolean;
  arm_finisher_active: boolean;
  remaining_synergist_muscles: MuscleRecoveryStatus[];
}

const COMPOUND_PATTERNS = new Set([
  'horizontal_press',
  'incline_press',
  'dip',
  'vertical_pull',
  'horizontal_row',
  'upper_back_row',
  'hip_hinge',
  'vertical_press',
  'upright_row',
  'close_grip_press',
  'squat',
  'leg_press',
  'single_leg_squat',
  'hip_thrust',
  'anti_extension',
  'hip_pelvic_curl',
  'anti_lateral_flexion',
]);

export function isCompoundExercise(exercise: ExerciseDefinition): boolean {
  if (COMPOUND_PATTERNS.has(exercise.movement_pattern)) return true;
  return exercise.muscles.filter((m) => m.weight >= 0.45).length >= 3;
}

/**
 * Computes today's Muscle Task Pool and enforces the Arm Finisher Lock Rule:
 * Arm isolation muscles stay locked in the finisher zone unless:
 *  - No remaining ready non-arm muscle in the task pool requires arm synergists, OR
 *  - User manually clicked "進入今日收尾" (`manualUnlock = true`).
 */
export function buildTaskPool(
  recoveryMap: Record<string, MuscleRecoveryStatus>,
  manualUnlock: boolean,
  alreadyHitMuscleIds: Set<string> = new Set()
): TaskPoolSummary {
  const allReady = Object.values(recoveryMap)
    .filter((s) => s.is_task_pool_ready && !alreadyHitMuscleIds.has(s.muscle.id))
    .sort((a, b) => {
      if (a.is_idle_overdue !== b.is_idle_overdue) return a.is_idle_overdue ? -1 : 1;
      if (b.idle_hours !== a.idle_hours) return b.idle_hours - a.idle_hours;
      return b.recovery_pct - a.recovery_pct;
    });

  const main_ready = allReady.filter((s) => !s.muscle.is_arm_finisher);
  const large_ready = allReady.filter((s) => s.muscle.tier === 'large');
  const aux_core_ready = allReady.filter((s) => s.muscle.tier !== 'large');
  const arm_finisher_ready = allReady.filter((s) => s.muscle.is_arm_finisher);
  const remaining_synergist_muscles = main_ready.filter((s) => s.muscle.requires_arm_synergist);

  const arm_finisher_auto_unlocked = remaining_synergist_muscles.length === 0;
  const arm_finisher_active = manualUnlock || arm_finisher_auto_unlocked;

  return {
    main_ready,
    large_ready,
    aux_core_ready,
    arm_finisher_ready,
    arm_finisher_auto_unlocked,
    arm_finisher_active,
    remaining_synergist_muscles,
  };
}

export function getExercisePriority(pref?: ExerciseUserPreference): ExercisePriority {
  if (pref?.priority) return pref.priority;
  if (pref?.deprioritized) return 'low';
  return 'medium';
}

export function cycleExercisePriority(current: ExercisePriority): ExercisePriority {
  if (current === 'high') return 'medium';
  if (current === 'medium') return 'low';
  return 'high';
}

export function getEffectiveExerciseSettings(
  exercise: ExerciseDefinition,
  prefs: Record<string, ExerciseUserPreference>
): Record<string, string> {
  const custom = prefs[exercise.id]?.custom_settings;
  return {
    ...exercise.default_settings,
    ...(custom ?? {}),
  };
}

export function getPrimaryMuscleId(exercise: ExerciseDefinition): string {
  const sorted = [...exercise.muscles].sort((a, b) => b.weight - a.weight);
  return sorted[0]?.muscle_id ?? '';
}

export function isArmFinisherExercise(exercise: ExerciseDefinition): boolean {
  const primaryId = getPrimaryMuscleId(exercise);
  return MUSCLE_MAP[primaryId]?.is_arm_finisher ?? false;
}

export function canPairAsNoAdjustSuperset(
  exA: ExerciseDefinition,
  exB: ExerciseDefinition,
  prefs: Record<string, ExerciseUserPreference>
): { compatible: boolean; sharedSettings: Record<string, string>; reason: string } {
  if (exA.id === exB.id) {
    return { compatible: false, sharedSettings: {}, reason: '' };
  }

  const primaryA = getPrimaryMuscleId(exA);
  const primaryB = getPrimaryMuscleId(exB);
  // Avoid pairing two exercises that hammer the exact same primary muscle or same pattern
  if (primaryA === primaryB || exA.movement_pattern === exB.movement_pattern) {
    return { compatible: false, sharedSettings: {}, reason: '' };
  }

  // Avoid heavy overlap where A's primary is a strong synergist (>= 0.65) in B or vice versa
  const aOverlapInB = exB.muscles.find((m) => m.muscle_id === primaryA)?.weight ?? 0;
  const bOverlapInA = exA.muscles.find((m) => m.muscle_id === primaryB)?.weight ?? 0;
  if (aOverlapInB >= 0.65 || bOverlapInA >= 0.65) {
    return { compatible: false, sharedSettings: {}, reason: '' };
  }

  const settingsA = getEffectiveExerciseSettings(exA, prefs);
  const settingsB = getEffectiveExerciseSettings(exB, prefs);

  // Rule 1: Same equipment with all `must_match_for_superset` fields identical
  if (exA.equipment_id === exB.equipment_id) {
    const eq = EQUIPMENT_MAP[exA.equipment_id];
    if (!eq) return { compatible: false, sharedSettings: {}, reason: '' };

    const sharedSettings: Record<string, string> = {};
    for (const field of eq.adjustable_fields) {
      const valA = settingsA[field.key] ?? field.default_value;
      const valB = settingsB[field.key] ?? field.default_value;
      if (field.must_match_for_superset) {
        if (valA !== valB) {
          return { compatible: false, sharedSettings: {}, reason: '' };
        }
        sharedSettings[field.key] = valA;
      }
    }

    const matchDesc = Object.entries(sharedSettings)
      .map(([k, v]) => {
        const lbl = eq.adjustable_fields.find((f) => f.key === k)?.label ?? k;
        return `${lbl}：${v}`;
      })
      .join(' · ');

    return {
      compatible: true,
      sharedSettings,
      reason: matchDesc ? `免改設定（${matchDesc}）` : `${eq.short_name}原地免換台`,
    };
  }

  return { compatible: false, sharedSettings: {}, reason: '' };
}

export interface TacticalDispatchOutput {
  task_pool: TaskPoolSummary;
  supersets: SupersetRecommendation[];
  compounds: SingleRecommendation[];
  isolations: SingleRecommendation[];
  singles: SingleRecommendation[];
}

export function buildTacticalRecommendations(params: {
  gym: GymProfile;
  recoveryMap: Record<string, MuscleRecoveryStatus>;
  prefs: Record<string, ExerciseUserPreference>;
  selectedEquipmentIds: string[];
  temporarilyOccupiedIds: string[];
  armFinisherManualUnlock: boolean;
  poolMode?: 'all' | 'large' | 'aux_core';
  alreadyHitMuscleIds?: Set<string>;
  exercises?: ExerciseDefinition[];
  equipmentMap?: Record<string, EquipmentDefinition>;
}): TacticalDispatchOutput {
  const {
    gym,
    recoveryMap,
    prefs,
    selectedEquipmentIds,
    temporarilyOccupiedIds,
    armFinisherManualUnlock,
    poolMode = 'all',
    alreadyHitMuscleIds = new Set(),
    exercises = EXERCISES,
    equipmentMap = EQUIPMENT_MAP,
  } = params;

  const taskPool = buildTaskPool(recoveryMap, armFinisherManualUnlock, alreadyHitMuscleIds);

  const activeMuscleIds = new Set<string>(
    poolMode === 'large'
      ? taskPool.large_ready.map((s) => s.muscle.id)
      : poolMode === 'aux_core'
        ? taskPool.aux_core_ready.map((s) => s.muscle.id)
        : [
            ...taskPool.main_ready.map((s) => s.muscle.id),
            ...(taskPool.arm_finisher_active
              ? taskPool.arm_finisher_ready.map((s) => s.muscle.id)
              : []),
          ]
  );

  const occupiedSet = new Set(temporarilyOccupiedIds);
  const selectedSet = new Set(selectedEquipmentIds);

  const eligibleExercises = exercises.filter((ex) => {
    // Stretching / myofascial release items live in the reference book, not heavy lifting dispatch
    if (ex.body_part === 'stretch') return false;
    const stock = gym.equipment_stock[ex.equipment_id] ?? 0;
    if (stock <= 0) return false;
    if (occupiedSet.has(ex.equipment_id)) return false;
    if (selectedSet.size > 0 && !selectedSet.has(ex.equipment_id)) return false;

    const primaryId = getPrimaryMuscleId(ex);
    const primaryTier = MUSCLE_MAP[primaryId]?.tier;

    if (poolMode === 'large') {
      if (primaryTier !== 'large') return false;
    } else if (poolMode === 'aux_core') {
      if (primaryTier === 'large') return false;
    } else {
      const isFinisher = isArmFinisherExercise(ex);
      if (isFinisher && !taskPool.arm_finisher_active) return false;
    }

    return true;
  });

  const singles: SingleRecommendation[] = eligibleExercises
    .map((ex) => {
      const primaryId = getPrimaryMuscleId(ex);
      const primaryStatus = recoveryMap[primaryId];
      const primaryRec = primaryStatus?.recovery_pct ?? 100;
      const priority = getExercisePriority(prefs[ex.id]);
      const deprioritized = priority === 'low';
      const isFinisher = isArmFinisherExercise(ex);

      let score = 0;
      const coveredMuscles: string[] = [];
      const reasonTags: string[] = [];

      for (const m of ex.muscles) {
        const st = recoveryMap[m.muscle_id];
        if (!st) continue;
        if (activeMuscleIds.has(m.muscle_id)) {
          const overdueBonus = st.is_idle_overdue ? 28 : 0;
          score += m.weight * (st.recovery_pct + overdueBonus);
          if (m.weight >= 0.45) coveredMuscles.push(m.muscle_id);
        } else if (st.recovery_pct < 55) {
          // Penalize hammering severely fatigued muscles
          score -= m.weight * (65 - st.recovery_pct) * 1.1;
        }
      }

      if (primaryStatus?.is_idle_overdue) {
        reasonTags.push('閒置超時');
      } else if (primaryRec >= 95) {
        reasonTags.push('滿血');
      } else if (primaryRec >= 85) {
        reasonTags.push(`恢復 ${primaryRec}%`);
      }

      if (priority === 'high') {
        score += 45;
        reasonTags.push('High');
      } else if (priority === 'low') {
        score -= 500;
        reasonTags.push('Low');
      }

      return {
        exercise: ex,
        score: Math.round(score * 10) / 10,
        primary_recovery_pct: primaryRec,
        covered_muscles: coveredMuscles,
        priority,
        deprioritized,
        is_arm_finisher: isFinisher,
        reason_tags: reasonTags,
      };
    })
    .filter((rec) => rec.covered_muscles.length > 0 || selectedSet.size > 0)
    .sort((a, b) => {
      const rank = { high: 2, medium: 1, low: 0 };
      if (rank[a.priority] !== rank[b.priority]) return rank[b.priority] - rank[a.priority];
      return b.score - a.score;
    });

  // Build top no-adjust in-place supersets from high-scoring non-low candidates
  const topCandidates = singles
    .filter((s) => s.priority !== 'low' && s.covered_muscles.length > 0 && s.primary_recovery_pct >= 80)
    .slice(0, 36);

  const supersets: SupersetRecommendation[] = [];
  const usedPairs = new Set<string>();

  for (let i = 0; i < topCandidates.length; i++) {
    for (let j = i + 1; j < topCandidates.length; j++) {
      const a = topCandidates[i];
      const b = topCandidates[j];
      const pairCheck = canPairAsNoAdjustSuperset(a.exercise, b.exercise, prefs);
      if (!pairCheck.compatible) continue;

      const eq = equipmentMap[a.exercise.equipment_id];
      if (!eq) continue;

      const dedupKey = `${a.exercise.equipment_id}:${[
        getPrimaryMuscleId(a.exercise),
        getPrimaryMuscleId(b.exercise),
      ]
        .sort()
        .join('+')}`;
      if (usedPairs.has(dedupKey)) continue;
      usedPairs.add(dedupKey);

      const combinedMuscles = Array.from(new Set([...a.covered_muscles, ...b.covered_muscles]));
      const supersetScore = Math.round((a.score + b.score) * 10) / 10;

      supersets.push({
        id: `ss_${a.exercise.id}__${b.exercise.id}`,
        exercise_a: a.exercise,
        exercise_b: b.exercise,
        equipment: eq,
        shared_settings: pairCheck.sharedSettings,
        reason: pairCheck.reason,
        score: supersetScore,
        covered_muscles: combinedMuscles,
      });
    }
  }

  supersets.sort((a, b) => b.score - a.score);

  const compounds = singles.filter((rec) => isCompoundExercise(rec.exercise));
  const isolations = singles.filter((rec) => !isCompoundExercise(rec.exercise));

  return {
    task_pool: taskPool,
    supersets: supersets.slice(0, 8),
    compounds,
    isolations,
    singles,
  };
}

/**
 * Computes the historical average effective volume (kg) for an exercise from logged sessions.
 */
export function getExerciseHistoricalAvgVolumeKg(
  exerciseId: string,
  sessions: WorkoutSession[]
): { avgKg: number; count: number } | null {
  const history = getExerciseHistory(exerciseId, sessions).filter(
    (h) => h.entry.total_volume_kg > 0
  );
  if (history.length === 0) return null;
  const sum = history.reduce((acc, h) => acc + h.entry.total_volume_kg, 0);
  return {
    avgKg: Math.round((sum / history.length) * 10) / 10,
    count: history.length,
  };
}

/**
 * Finds the latest historical log entries for a given exercise across ALL gyms.
 */
export function getExerciseHistory(
  exerciseId: string,
  sessions: WorkoutSession[]
): Array<{ session: WorkoutSession; entry: ExerciseLogEntry }> {
  const results: Array<{ session: WorkoutSession; entry: ExerciseLogEntry }> = [];
  const sorted = [...sessions].sort((a, b) => b.ended_at - a.ended_at);
  for (const session of sorted) {
    for (const entry of session.entries) {
      if (entry.exercise_id === exerciseId) {
        results.push({ session, entry });
      }
    }
  }
  return results;
}

/**
 * Auto pre-fills sets, weights, unit, and equipment settings for an exercise,
 * applying the binary effort progressive overload rule ("有餘力" -> micro increment,
 * "剛好" -> hold, anti-drop guard if volume decreased).
 */
export function buildPrefilledDraft(
  exerciseId: string,
  sessions: WorkoutSession[],
  prefs: Record<string, ExerciseUserPreference>
): ActiveExerciseDraft {
  const exercise = EXERCISE_MAP[exerciseId];
  const pref = prefs[exerciseId];
  const history = getExerciseHistory(exerciseId, sessions);
  const latest = history[0]?.entry;
  const previous = history[1]?.entry;

  const unit: WeightUnit = pref?.unit ?? latest?.unit ?? 'kg';
  const equipment_settings = {
    ...(exercise?.default_settings ?? {}),
    ...(latest?.equipment_settings ?? {}),
    ...(pref?.custom_settings ?? {}),
  };

  // First-time defaults
  if (!latest) {
    const primaryMuscle = exercise ? MUSCLE_MAP[getPrimaryMuscleId(exercise)] : undefined;
    const isBodyweight = exercise?.load_type === 'bodyweight';
    const baseKg = isBodyweight
      ? 0
      : primaryMuscle?.tier === 'large'
        ? 40
        : primaryMuscle?.tier === 'small'
          ? 15
          : 10;
    const startWeight = fromKg(baseKg, unit);
    const warmupWeight = isBodyweight ? 0 : roundHalf(startWeight * 0.5);
    const defaultReps = primaryMuscle?.tier === 'modifier_core' ? 15 : 10;

    return {
      exercise_id: exerciseId,
      unit,
      equipment_settings,
      effort: 'just_right',
      sets: [
        {
          id: `s_w_${Date.now()}_0`,
          is_warmup: true,
          weight: warmupWeight,
          reps: defaultReps,
          completed: false,
        },
        {
          id: `s_1_${Date.now()}_1`,
          is_warmup: false,
          weight: startWeight,
          reps: defaultReps,
          completed: false,
        },
        {
          id: `s_2_${Date.now()}_2`,
          is_warmup: false,
          weight: startWeight,
          reps: defaultReps,
          completed: false,
        },
        {
          id: `s_3_${Date.now()}_3`,
          is_warmup: false,
          weight: startWeight,
          reps: defaultReps,
          completed: false,
        },
      ],
    };
  }

  // Determine whether progressive overload bump applies
  const volumeDidNotDrop =
    !previous || latest.total_volume_kg >= previous.total_volume_kg - 0.1;
  const shouldBumpWeight = latest.effort === 'had_reserve' && volumeDidNotDrop;

  const primaryMuscle = exercise ? MUSCLE_MAP[getPrimaryMuscleId(exercise)] : undefined;
  const lastWorkingSets = latest.sets.filter((s) => !s.is_warmup);
  const workingSource =
    lastWorkingSets.length > 0
      ? lastWorkingSets
      : [{ id: 'fallback', is_warmup: false, weight: 20, reps: 10, completed: false }];

  const bumpAmount = (() => {
    if (!shouldBumpWeight) return 0;
    if (exercise?.load_type === 'bodyweight') return 0;
    const avgW = workingSource.reduce((a, s) => a + s.weight, 0) / workingSource.length;
    if (unit === 'lb') {
      if (primaryMuscle?.tier === 'large') return 5;
      return avgW < 30 ? 1 : 2.5;
    }
    if (primaryMuscle?.tier === 'large') return 2.5;
    return avgW < 15 ? 0.5 : 1;
  })();

  const convertedWorking: WorkoutSetEntry[] = workingSource.map((s, idx) => {
    const convertedWeight = convertWeightBetweenUnits(s.weight, latest.unit, unit);
    const nextWeight = roundHalf(convertedWeight + bumpAmount);
    return {
      id: `s_${Date.now()}_${idx + 1}`,
      is_warmup: false,
      weight: nextWeight,
      reps: s.reps,
      completed: false,
    };
  });

  const firstWorkingWeight = convertedWorking[0]?.weight ?? 0;
  const warmupSet: WorkoutSetEntry = {
    id: `s_w_${Date.now()}_0`,
    is_warmup: true,
    weight: exercise?.load_type === 'bodyweight' ? 0 : roundHalf(firstWorkingWeight * 0.5),
    reps: Math.max(8, Math.min(12, convertedWorking[0]?.reps ?? 10)),
    completed: false,
  };

  return {
    exercise_id: exerciseId,
    unit,
    equipment_settings,
    effort: 'just_right',
    sets: [warmupSet, ...convertedWorking],
  };
}
