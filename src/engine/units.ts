import type { ExerciseDefinition, WeightUnit, WorkoutSetEntry } from '../types/domain';

export const LB_TO_KG = 0.453592;
export const KG_TO_LB = 1 / LB_TO_KG;

export function roundHalf(value: number): number {
  return Math.round(value * 2) / 2;
}

export function toKg(weight: number, unit: WeightUnit): number {
  if (!Number.isFinite(weight) || weight < 0) return 0;
  return unit === 'lb' ? weight * LB_TO_KG : weight;
}

export function fromKg(kg: number, unit: WeightUnit): number {
  if (!Number.isFinite(kg) || kg < 0) return 0;
  return unit === 'lb' ? roundHalf(kg * KG_TO_LB) : roundHalf(kg);
}

export function convertWeightBetweenUnits(
  weight: number,
  from: WeightUnit,
  to: WeightUnit
): number {
  if (from === to) return roundHalf(weight);
  const kg = toKg(weight, from);
  return fromKg(kg, to);
}

export function computeSetEffectiveWeightKg(
  set: WorkoutSetEntry,
  unit: WeightUnit,
  exercise: ExerciseDefinition,
  bodyweightKg: number
): number {
  const externalKg = toKg(set.weight, unit);
  if (exercise.load_type === 'external') {
    return externalKg;
  }
  const bwPart = Math.max(0, bodyweightKg) * (exercise.bodyweight_ratio || 0);
  return bwPart + externalKg;
}

export function computeSetVolumeKg(
  set: WorkoutSetEntry,
  unit: WeightUnit,
  exercise: ExerciseDefinition,
  bodyweightKg: number
): number {
  if (set.is_warmup || !set.completed || set.reps <= 0) {
    return 0;
  }
  const effectiveWeight = computeSetEffectiveWeightKg(set, unit, exercise, bodyweightKg);
  const unilateralFactor = exercise.is_unilateral ? 2 : 1;
  return effectiveWeight * set.reps * unilateralFactor;
}

export function computeEntryVolumeKg(
  sets: WorkoutSetEntry[],
  unit: WeightUnit,
  exercise: ExerciseDefinition,
  bodyweightKg: number
): number {
  let total = 0;
  for (const s of sets) {
    total += computeSetVolumeKg(s, unit, exercise, bodyweightKg);
  }
  return Math.round(total * 10) / 10;
}

export interface PlateBreakdown {
  targetTotalKg: number;
  barWeightKg: number;
  perSideTargetKg: number;
  platesPerSide: Array<{ weight: number; count: number }>;
  achievableTotalKg: number;
  remainderKg: number;
}

export function computePlatesPerSide(
  targetTotalKg: number,
  barWeightKg: number,
  availablePlatesKg: number[]
): PlateBreakdown {
  const safeTarget = Math.max(0, targetTotalKg);
  const safeBar = Math.max(0, barWeightKg);
  if (safeTarget <= safeBar) {
    return {
      targetTotalKg: safeTarget,
      barWeightKg: safeBar,
      perSideTargetKg: 0,
      platesPerSide: [],
      achievableTotalKg: safeBar,
      remainderKg: 0,
    };
  }

  const perSideTarget = (safeTarget - safeBar) / 2;
  const sortedPlates = [...availablePlatesKg]
    .filter((p) => p > 0)
    .sort((a, b) => b - a);

  let remaining = perSideTarget;
  const platesPerSide: Array<{ weight: number; count: number }> = [];

  for (const plate of sortedPlates) {
    if (remaining + 1e-6 >= plate) {
      const count = Math.floor((remaining + 1e-6) / plate);
      if (count > 0) {
        platesPerSide.push({ weight: plate, count });
        remaining = Math.max(0, remaining - count * plate);
      }
    }
  }

  const loadedPerSide = platesPerSide.reduce((acc, p) => acc + p.weight * p.count, 0);
  const achievableTotalKg = Math.round((safeBar + loadedPerSide * 2) * 100) / 100;
  const remainderKg = Math.round(Math.max(0, safeTarget - achievableTotalKg) * 100) / 100;

  return {
    targetTotalKg: safeTarget,
    barWeightKg: safeBar,
    perSideTargetKg: Math.round(perSideTarget * 100) / 100,
    platesPerSide,
    achievableTotalKg,
    remainderKg,
  };
}
