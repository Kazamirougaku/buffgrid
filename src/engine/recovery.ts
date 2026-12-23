import { EXERCISE_MAP, MUSCLES, MUSCLE_MAP } from '../data/registry';
import type {
  ExerciseLogEntry,
  MuscleDefinition,
  MuscleGradientStops,
  MuscleRecoveryStatus,
  WorkoutSession,
} from '../types/domain';

const MS_PER_HOUR = 3600_000;
const MS_30_DAYS = 30 * 24 * MS_PER_HOUR;

export interface BaselineResult {
  baseline_kg: number;
  source: 'default' | 'rolling_30d' | 'comeback_85pct';
  rolling_30d_count: number;
}

/**
 * Computes personal single-session baseline for a muscle at timestamp `asOf`:
 * 1. Rolling 30-day arithmetic mean if >= 1 session in past 30 days
 * 2. Comeback buffer: most recent historical session * 85% if > 30 days gap
 * 3. Default tier baseline if never trained
 */
export function computeMuscleBaseline(
  muscleId: string,
  sessions: WorkoutSession[],
  asOf: number
): BaselineResult {
  const muscle = MUSCLE_MAP[muscleId];
  const fallback = muscle ? muscle.default_baseline_kg : 1000;

  const relevant = sessions
    .filter((s) => s.ended_at <= asOf && (s.muscle_volumes_kg[muscleId] ?? 0) > 0)
    .sort((a, b) => a.ended_at - b.ended_at);

  if (relevant.length === 0) {
    return { baseline_kg: fallback, source: 'default', rolling_30d_count: 0 };
  }

  const windowStart = asOf - MS_30_DAYS;
  const inWindow = relevant.filter((s) => s.ended_at >= windowStart);

  if (inWindow.length > 0) {
    const sum = inWindow.reduce((acc, s) => acc + (s.muscle_volumes_kg[muscleId] ?? 0), 0);
    return {
      baseline_kg: Math.round((sum / inWindow.length) * 10) / 10,
      source: 'rolling_30d',
      rolling_30d_count: inWindow.length,
    };
  }

  // Comeback buffer: most recent older session * 85%
  const mostRecent = relevant[relevant.length - 1];
  const comeback = (mostRecent.muscle_volumes_kg[muscleId] ?? fallback) * 0.85;
  return {
    baseline_kg: Math.max(100, Math.round(comeback * 10) / 10),
    source: 'comeback_85pct',
    rolling_30d_count: 0,
  };
}

/**
 * Summarizes muscle weighted volumes and drain percentages for a completed session,
 * using historical sessions prior to `sessionEndedAt` for personal baselines.
 */
export function computeSessionMuscleImpact(
  entries: ExerciseLogEntry[],
  priorSessions: WorkoutSession[],
  sessionEndedAt: number
): {
  muscle_volumes_kg: Record<string, number>;
  muscle_drain_pct: Record<string, number>;
} {
  const weightedVolumes: Record<string, number> = {};
  const effortAdjustedVolumes: Record<string, number> = {};

  for (const entry of entries) {
    const exercise = EXERCISE_MAP[entry.exercise_id];
    if (!exercise || entry.total_volume_kg <= 0) continue;

    const effortFactor = entry.effort === 'had_reserve' ? 0.8 : 1.0;

    for (const m of exercise.muscles) {
      const vol = entry.total_volume_kg * m.weight;
      weightedVolumes[m.muscle_id] = (weightedVolumes[m.muscle_id] ?? 0) + vol;
      effortAdjustedVolumes[m.muscle_id] =
        (effortAdjustedVolumes[m.muscle_id] ?? 0) + vol * effortFactor;
    }
  }

  const muscle_volumes_kg: Record<string, number> = {};
  const muscle_drain_pct: Record<string, number> = {};

  for (const [muscleId, vol] of Object.entries(weightedVolumes)) {
    const roundedVol = Math.round(vol * 10) / 10;
    muscle_volumes_kg[muscleId] = roundedVol;

    const { baseline_kg } = computeMuscleBaseline(muscleId, priorSessions, sessionEndedAt);
    const effortVol = effortAdjustedVolumes[muscleId] ?? 0;
    const rawDrain = (effortVol / Math.max(1, baseline_kg)) * 80;
    muscle_drain_pct[muscleId] = Math.round(Math.min(100, Math.max(0, rawDrain)) * 10) / 10;
  }

  return { muscle_volumes_kg, muscle_drain_pct };
}

/**
 * Computes live recovery status across all 35 anatomical muscles at `now`.
 */
export function computeAllMuscleRecovery(
  sessions: WorkoutSession[],
  now = Date.now(),
  muscleList: MuscleDefinition[] = MUSCLES
): Record<string, MuscleRecoveryStatus> {
  const chronological = [...sessions]
    .filter((s) => s.ended_at <= now)
    .sort((a, b) => a.ended_at - b.ended_at);

  const result: Record<string, MuscleRecoveryStatus> = {};

  for (const muscle of muscleList) {
    let recovery = 100;
    let lastEventTime: number | null = null;
    let lastTrainedAt: number | null = null;
    let lastVolumeKg = 0;

    for (const session of chronological) {
      const drain = session.muscle_drain_pct[muscle.id] ?? 0;
      const vol = session.muscle_volumes_kg[muscle.id] ?? 0;
      if (drain <= 0 && vol <= 0) continue;

      if (lastEventTime !== null) {
        const dtHours = Math.max(0, (session.ended_at - lastEventTime) / MS_PER_HOUR);
        const recovered = (dtHours / muscle.cooldown_hours) * 100;
        recovery = Math.min(100, recovery + recovered);
      }

      recovery = Math.max(0, recovery - drain);
      lastEventTime = session.ended_at;
      lastTrainedAt = session.ended_at;
      lastVolumeKg = vol;
    }

    let hoursToFull = 0;
    let fullAtTimestamp: number | null = null;
    let idleHours = 0;

    if (lastEventTime !== null) {
      const dtHours = Math.max(0, (now - lastEventTime) / MS_PER_HOUR);
      const hoursNeededFromLast = ((100 - recovery) / 100) * muscle.cooldown_hours;

      if (dtHours >= hoursNeededFromLast) {
        recovery = 100;
        fullAtTimestamp = lastEventTime + hoursNeededFromLast * MS_PER_HOUR;
        idleHours = Math.max(0, dtHours - hoursNeededFromLast);
        hoursToFull = 0;
      } else {
        recovery = Math.min(100, recovery + (dtHours / muscle.cooldown_hours) * 100);
        hoursToFull = Math.max(0, hoursNeededFromLast - dtHours);
        fullAtTimestamp = now + hoursToFull * MS_PER_HOUR;
        idleHours = 0;
      }
    }

    const roundedRecovery = Math.round(recovery);
    const isIdleOverdue =
      lastTrainedAt !== null &&
      roundedRecovery >= 100 &&
      idleHours >= muscle.idle_threshold_hours;
    const isTaskPoolReady = roundedRecovery >= 85 || isIdleOverdue;

    const baselineInfo = computeMuscleBaseline(muscle.id, chronological, now);

    result[muscle.id] = {
      muscle,
      recovery_pct: roundedRecovery,
      hours_to_full: Math.round(hoursToFull * 10) / 10,
      full_at_timestamp: fullAtTimestamp,
      idle_hours: Math.round(idleHours * 10) / 10,
      is_idle_overdue: isIdleOverdue,
      is_task_pool_ready: isTaskPoolReady,
      baseline_kg: baselineInfo.baseline_kg,
      baseline_source: baselineInfo.source,
      rolling_30d_count: baselineInfo.rolling_30d_count,
      last_trained_at: lastTrainedAt,
      last_volume_kg: lastVolumeKg,
    };
  }

  return result;
}

export interface VisualZoneSummary {
  zone_id: string;
  label: string;
  recovery_pct: number;
  is_idle_overdue: boolean;
  sub_muscles: MuscleRecoveryStatus[];
}

/**
 * Aggregates 30 surface muscles into the 27 clickable SVG visual zones
 * (merging quadriceps, biceps, triceps sub-heads at the visual layer).
 */
export function computeVisualZoneSummaries(
  recoveryMap: Record<string, MuscleRecoveryStatus>
): Record<string, VisualZoneSummary> {
  const groups: Record<string, MuscleRecoveryStatus[]> = {};

  for (const status of Object.values(recoveryMap)) {
    const zoneId = status.muscle.svg_zone_id;
    if (!zoneId || status.muscle.is_deep) continue;
    if (!groups[zoneId]) groups[zoneId] = [];
    groups[zoneId].push(status);
  }

  const summaries: Record<string, VisualZoneSummary> = {};
  for (const [zoneId, list] of Object.entries(groups)) {
    // Conservative min so any fatigued sub-head stands out immediately
    const minRecovery = Math.min(...list.map((s) => s.recovery_pct));
    const anyOverdue = list.some((s) => s.is_idle_overdue);
    const label = list[0].muscle.visual_group_name || list[0].muscle.name_zh;
    summaries[zoneId] = {
      zone_id: zoneId,
      label,
      recovery_pct: minRecovery,
      is_idle_overdue: anyOverdue,
      sub_muscles: list,
    };
  }

  return summaries;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function lerpColor(hexA: string, hexB: string, t: number): string {
  const [r1, g1, b1] = hexToRgb(hexA);
  const [r2, g2, b2] = hexToRgb(hexB);
  const clamped = Math.max(0, Math.min(1, t));
  const r = Math.round(r1 + (r2 - r1) * clamped);
  const g = Math.round(g1 + (g2 - g1) * clamped);
  const b = Math.round(b1 + (b2 - b1) * clamped);
  return `rgb(${r}, ${g}, ${b})`;
}

export function getRecoveryColor(pct: number, stops: MuscleGradientStops): string {
  const p = Math.max(0, Math.min(100, pct));
  if (p <= 35) return lerpColor(stops.fatigued_0, stops.low_35, p / 35);
  if (p <= 65) return lerpColor(stops.low_35, stops.mid_65, (p - 35) / 30);
  if (p <= 85) return lerpColor(stops.mid_65, stops.ready_85, (p - 65) / 20);
  return lerpColor(stops.ready_85, stops.full_100, (p - 85) / 15);
}
