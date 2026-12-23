import { describe, expect, it } from 'vitest';
import {
  CHARACTERS,
  CHARACTER_SVG_MAP,
  DEFAULT_GYMS,
  EQUIPMENT_LIST,
  EQUIPMENT_MAP,
  EXERCISES,
  EXERCISE_MAP,
  MUSCLES,
  MUSCLE_MAP,
  THEMES,
} from '../src/data/registry';
import {
  buildPrefilledDraft,
  buildTacticalRecommendations,
  canPairAsNoAdjustSuperset,
  cycleExercisePriority,
  getExerciseHistoricalAvgVolumeKg,
  getPrimaryMuscleId,
  isCompoundExercise,
} from '../src/engine/dispatch';
import { MUSCLE_UI_GROUPS } from '../src/data/muscleGroups';
import {
  computeAllMuscleRecovery,
  computeMuscleBaseline,
  computeSessionMuscleImpact,
  computeVisualZoneSummaries,
} from '../src/engine/recovery';
import {
  computeEntryVolumeKg,
  computePlatesPerSide,
  convertWeightBetweenUnits,
  LB_TO_KG,
  toKg,
} from '../src/engine/units';
import {
  createInitialAppState,
  parseBackupJson,
  serializeBackupJson,
} from '../src/storage/db';
import type { ExerciseLogEntry, WorkoutSession } from '../src/types/domain';

const HOUR = 3600_000;
const DAY = 24 * HOUR;

describe('1. Data-Driven Architecture & Schema Integrity', () => {
  it('defines all 35 anatomical muscles (30 surface + 5 deep) with valid tiers & cooldowns', () => {
    expect(MUSCLES.length).toBe(35);
    const deep = MUSCLES.filter((m) => m.is_deep);
    const surface = MUSCLES.filter((m) => !m.is_deep);
    expect(deep.length).toBe(5);
    expect(surface.length).toBe(30);

    const uniqueZones = new Set(surface.map((m) => m.svg_zone_id).filter(Boolean));
    expect(uniqueZones.size).toBe(27); // 30 surface minus 3 merged pairs (quads, biceps, triceps)
  });

  it('provides 4 racing themes and 3 core sandwich-structured SVG characters covering all 27 zones', () => {
    expect(THEMES.length).toBe(4);
    const charIds = CHARACTERS.map((c) => c.id);
    expect(charIds).toContain('lycan');
    expect(charIds).toContain('bear');
    expect(charIds).toContain('human_male');

    // Verify all 35 muscles are partitioned into the 5 UI categories without gaps/duplicates
    const groupedIds = MUSCLE_UI_GROUPS.flatMap((g) => g.muscleIds);
    expect(groupedIds.length).toBe(35);
    expect(new Set(groupedIds).size).toBe(35);

    const requiredZones = Array.from(
      new Set(MUSCLES.filter((m) => !m.is_deep && m.svg_zone_id).map((m) => m.svg_zone_id!))
    );

    for (const char of CHARACTERS) {
      const svg = CHARACTER_SVG_MAP[char.id];
      expect(svg, `Missing SVG for ${char.id}`).toBeTruthy();
      expect(svg).toContain('id="base-layer"');
      expect(svg).toContain('id="muscle-fill-layer"');
      expect(svg).toContain('id="shading-lineart-overlay"');

      for (const zoneId of requiredZones) {
        expect(svg, `${char.id}.svg missing zone ${zoneId}`).toContain(`data-zone="${zoneId}"`);
      }
    }
  });

  it('validates 100-150 reference-grade exercises with all 15 fields and valid foreign keys', () => {
    expect(EXERCISES.length).toBeGreaterThanOrEqual(100);
    expect(EXERCISES.length).toBeLessThanOrEqual(150);

    const coveredMuscles = new Set<string>();
    const seenIds = new Set<string>();

    for (const ex of EXERCISES) {
      expect(seenIds.has(ex.id), `Duplicate exercise id: ${ex.id}`).toBe(false);
      seenIds.add(ex.id);

      expect(ex.names.zh.length).toBeGreaterThan(0);
      expect(ex.names.en.length).toBeGreaterThan(0);
      expect(ex.names.aliases.length).toBeGreaterThan(0);
      expect(ex.movement_pattern.length).toBeGreaterThan(0);

      const eq = EQUIPMENT_MAP[ex.equipment_id];
      expect(eq, `Unknown equipment_id ${ex.equipment_id} on ${ex.id}`).toBeTruthy();

      for (const field of eq.adjustable_fields) {
        const val = ex.default_settings[field.key];
        if (val !== undefined) {
          expect(
            field.options.includes(val),
            `Invalid default_setting ${field.key}=${val} on ${ex.id}`
          ).toBe(true);
        }
      }

      expect(ex.muscles.length).toBeGreaterThan(0);
      for (const m of ex.muscles) {
        expect(MUSCLE_MAP[m.muscle_id], `Unknown muscle ${m.muscle_id} on ${ex.id}`).toBeTruthy();
        expect(m.weight).toBeGreaterThan(0);
        expect(m.weight).toBeLessThanOrEqual(1.0);
        coveredMuscles.add(m.muscle_id);
      }

      expect(ex.mind_muscle_cue.length).toBeGreaterThan(0);
      expect(ex.quick_cues.length).toBe(3);
      expect(ex.setup.length).toBeGreaterThan(0);
      expect(ex.execution.length).toBeGreaterThan(0);
      expect(ex.breathing.length).toBeGreaterThan(0);
      expect(ex.common_mistakes.length).toBeGreaterThan(0);
      expect(ex.equipment_nuances.length).toBeGreaterThan(0);
    }

    // Every single one of the 35 muscles must be trainable by at least one exercise
    for (const m of MUSCLES) {
      expect(coveredMuscles.has(m.id), `No exercise targets muscle ${m.id}`).toBe(true);
    }
    expect(EQUIPMENT_LIST.length).toBeGreaterThanOrEqual(15);
    const validCategories = new Set(['自由重量', '固定軌跡', '滑輪']);
    for (const eq of EQUIPMENT_LIST) {
      expect(validCategories.has(eq.category), `Unexpected category ${eq.category} on ${eq.id}`).toBe(true);
    }
  });
});

describe('2. Dual-Unit Normalization, Volume & Plate Calculator', () => {
  it('converts lb to kg accurately and excludes warmup sets while doubling unilateral sets', () => {
    expect(toKg(100, 'lb')).toBeCloseTo(100 * LB_TO_KG, 4);
    expect(convertWeightBetweenUnits(20, 'kg', 'lb')).toBe(44);

    // Unilateral dumbbell row
    const uniEx = EXERCISE_MAP['dumbbell_single_arm_row'];
    const vol = computeEntryVolumeKg(
      [
        { id: 'w', is_warmup: true, weight: 10, reps: 12, completed: true },
        { id: 's1', is_warmup: false, weight: 20, reps: 10, completed: true },
        { id: 's2', is_warmup: false, weight: 20, reps: 10, completed: false },
      ],
      'kg',
      uniEx,
      75
    );
    // Only s1 counts, unilateral x2 => 20 * 10 * 2 = 400
    expect(vol).toBe(400);

    // Weighted bodyweight pull-up (ratio 1.0)
    const pullup = EXERCISE_MAP['pull_up_wide'];
    const pullupVol = computeEntryVolumeKg(
      [{ id: 's1', is_warmup: false, weight: 10, reps: 8, completed: true }],
      'kg',
      pullup,
      70
    );
    // (70 * 1.0 + 10) * 8 = 640
    expect(pullupVol).toBe(640);
  });

  it('computes single-side barbell plate breakdown accurately', () => {
    const res = computePlatesPerSide(100, 20, [25, 20, 15, 10, 5, 2.5, 1.25]);
    expect(res.perSideTargetKg).toBe(40);
    expect(res.platesPerSide).toEqual([
      { weight: 25, count: 1 },
      { weight: 15, count: 1 },
    ]);
    expect(res.achievableTotalKg).toBe(100);
    expect(res.remainderKg).toBe(0);
  });
});

describe('3. Recovery Engine, 30-Day Rolling Average & 85% Comeback Buffer', () => {
  it('uses 30-day arithmetic mean when records exist, and 85% comeback buffer after >30d hiatus', () => {
    const now = Date.UTC(2026, 11, 20);
    const makeSession = (id: string, endedAt: number, pecVol: number): WorkoutSession => ({
      id,
      gym_id: 'commercial_full',
      gym_name: 'Gym',
      started_at: endedAt - HOUR,
      ended_at: endedAt,
      total_volume_kg: pecVol,
      entries: [],
      muscle_volumes_kg: { pec_sternocostal: pecVol },
      muscle_drain_pct: { pec_sternocostal: 80 },
    });

    // 2 sessions inside 30d: 2000 & 2600 -> mean = 2300
    const s1 = makeSession('s1', now - 10 * DAY, 2000);
    const s2 = makeSession('s2', now - 4 * DAY, 2600);
    const rolling = computeMuscleBaseline('pec_sternocostal', [s1, s2], now);
    expect(rolling.source).toBe('rolling_30d');
    expect(rolling.baseline_kg).toBe(2300);

    // Only an older session 45 days ago: 2000 * 0.85 = 1700
    const oldSession = makeSession('old', now - 45 * DAY, 2000);
    const comeback = computeMuscleBaseline('pec_sternocostal', [oldSession], now);
    expect(comeback.source).toBe('comeback_85pct');
    expect(comeback.baseline_kg).toBe(1700);
  });

  it('applies effort factor (1.0 vs 0.8), linear recovery, idle overdue, and visual zone merge', () => {
    const now = Date.UTC(2026, 11, 20);
    const entryRight: ExerciseLogEntry = {
      id: 'e1',
      exercise_id: 'barbell_flat_bench_press',
      unit: 'kg',
      equipment_settings: {},
      sets: [{ id: '1', is_warmup: false, weight: 100, reps: 22, completed: true }],
      effort: 'just_right',
      total_volume_kg: 2200, // equals pec_sternocostal default baseline 2200
      completed_at: now - 36 * HOUR,
    };
    const impactRight = computeSessionMuscleImpact([entryRight], [], now - 36 * HOUR);
    expect(impactRight.muscle_drain_pct.pec_sternocostal).toBe(80);

    const impactReserve = computeSessionMuscleImpact(
      [{ ...entryRight, effort: 'had_reserve' }],
      [],
      now - 36 * HOUR
    );
    expect(impactReserve.muscle_drain_pct.pec_sternocostal).toBe(64);

    // 36h elapsed on 72h cooldown => +50% recovered => 20% + 50% = 70%
    const session: WorkoutSession = {
      id: 's_rec',
      gym_id: 'commercial_full',
      gym_name: 'Gym',
      started_at: now - 37 * HOUR,
      ended_at: now - 36 * HOUR,
      total_volume_kg: 2200,
      entries: [entryRight],
      muscle_volumes_kg: impactRight.muscle_volumes_kg,
      muscle_drain_pct: impactRight.muscle_drain_pct,
    };
    const rec = computeAllMuscleRecovery([session], now);
    expect(rec.pec_sternocostal.recovery_pct).toBe(70);
    expect(rec.pec_sternocostal.is_idle_overdue).toBe(false);

    // 10 days later => fully recovered & idle > 72h => overdue!
    const recLater = computeAllMuscleRecovery([session], now + 10 * DAY);
    expect(recLater.pec_sternocostal.recovery_pct).toBe(100);
    expect(recLater.pec_sternocostal.is_idle_overdue).toBe(true);

    // Visual zone merge check (quadriceps combines rectus_femoris & vastus_group)
    const zones = computeVisualZoneSummaries(rec);
    expect(zones.quadriceps.sub_muscles.length).toBe(2);
    expect(zones.biceps.sub_muscles.length).toBe(2);
    expect(zones.triceps.sub_muscles.length).toBe(2);
  });
});

describe('4. Tactical Dispatch, Zero-Adjust Supersets, Arm Finisher Lock & Progressive Overload', () => {
  it('pairs same-pulley-height cable exercises as no-adjust supersets and rejects mismatched heights', () => {
    const highFly = EXERCISE_MAP['cable_high_to_low_fly']; // pulley_height: 高
    const highStraightArm = EXERCISE_MAP['cable_straight_arm_pulldown']; // pulley_height: 高
    const lowFly = EXERCISE_MAP['cable_low_to_high_fly']; // pulley_height: 低(底部)

    const okPair = canPairAsNoAdjustSuperset(highFly, highStraightArm, {});
    expect(okPair.compatible).toBe(true);
    expect(okPair.sharedSettings.pulley_height).toBe('高');

    const badPair = canPairAsNoAdjustSuperset(highStraightArm, lowFly, {});
    expect(badPair.compatible).toBe(false);
  });

  it('locks arm finishers while upper-body push/pull remain ready, and unlocks manually or when fatigued', () => {
    const now = Date.UTC(2026, 11, 20);
    const freshRecovery = computeAllMuscleRecovery([], now);
    const gym = DEFAULT_GYMS[0];

    // Locked by default when fresh upper body muscles exist
    const lockedDispatch = buildTacticalRecommendations({
      gym,
      recoveryMap: freshRecovery,
      prefs: {},
      selectedEquipmentIds: [],
      temporarilyOccupiedIds: [],
      armFinisherManualUnlock: false,
    });
    expect(lockedDispatch.task_pool.arm_finisher_active).toBe(false);
    expect(lockedDispatch.singles.some((s) => s.is_arm_finisher)).toBe(false);

    // Manually unlocked -> arm exercises appear
    const unlockedDispatch = buildTacticalRecommendations({
      gym,
      recoveryMap: freshRecovery,
      prefs: {},
      selectedEquipmentIds: [],
      temporarilyOccupiedIds: [],
      armFinisherManualUnlock: true,
    });
    expect(unlockedDispatch.task_pool.arm_finisher_active).toBe(true);
    expect(unlockedDispatch.singles.some((s) => s.is_arm_finisher)).toBe(true);

    // Priority 3-stage cycle & ranking
    expect(cycleExercisePriority('high')).toBe('medium');
    expect(cycleExercisePriority('medium')).toBe('low');
    expect(cycleExercisePriority('low')).toBe('high');

    const prioDispatch = buildTacticalRecommendations({
      gym,
      recoveryMap: freshRecovery,
      prefs: {
        barbell_flat_bench_press: {
          exercise_id: 'barbell_flat_bench_press',
          unit: 'kg',
          custom_settings: {},
          priority: 'low',
        },
        barbell_decline_bench_press: {
          exercise_id: 'barbell_decline_bench_press',
          unit: 'kg',
          custom_settings: {},
          priority: 'high',
        },
      },
      selectedEquipmentIds: ['barbell'],
      temporarilyOccupiedIds: [],
      armFinisherManualUnlock: false,
      poolMode: 'large',
    });
    expect(prioDispatch.singles[0].exercise.id).toBe('barbell_decline_bench_press');
    expect(prioDispatch.singles[0].priority).toBe('high');
    const last = prioDispatch.singles[prioDispatch.singles.length - 1];
    expect(last.exercise.id).toBe('barbell_flat_bench_press');
    expect(last.priority).toBe('low');

    // Pool mode separation: large vs aux_core
    const auxDispatch = buildTacticalRecommendations({
      gym,
      recoveryMap: freshRecovery,
      prefs: {},
      selectedEquipmentIds: [],
      temporarilyOccupiedIds: [],
      armFinisherManualUnlock: true,
      poolMode: 'aux_core',
    });
    expect(auxDispatch.singles.some((s) => s.is_arm_finisher)).toBe(true);
    const stretchExercises = EXERCISES.filter((e) => e.body_part === 'stretch');
    expect(stretchExercises.length).toBeGreaterThanOrEqual(12);
    expect(
      auxDispatch.singles.every((s) => s.exercise.body_part !== 'stretch')
    ).toBe(true);
    expect(
      auxDispatch.singles.every((s) => MUSCLE_MAP[getPrimaryMuscleId(s.exercise)]?.tier !== 'large')
    ).toBe(true);
  });

  it('auto bumps weight after had_reserve, holds after just_right, and guards against volume drop', () => {
    const now = Date.UTC(2026, 11, 20);
    const s1: WorkoutSession = {
      id: 'h1',
      gym_id: 'commercial_full',
      gym_name: 'Gym',
      started_at: now - 5 * DAY,
      ended_at: now - 5 * DAY,
      total_volume_kg: 1800,
      entries: [
        {
          id: 'e1',
          exercise_id: 'barbell_flat_bench_press',
          unit: 'kg',
          equipment_settings: {},
          sets: [
            { id: '1', is_warmup: false, weight: 60, reps: 10, completed: true },
            { id: '2', is_warmup: false, weight: 60, reps: 10, completed: true },
            { id: '3', is_warmup: false, weight: 60, reps: 10, completed: true },
          ],
          effort: 'had_reserve',
          total_volume_kg: 1800,
          completed_at: now - 5 * DAY,
        },
      ],
      muscle_volumes_kg: {},
      muscle_drain_pct: {},
    };

    const bumped = buildPrefilledDraft('barbell_flat_bench_press', [s1], {});
    expect(bumped.sets[0].is_warmup).toBe(true);
    expect(bumped.sets[1].weight).toBe(62.5); // +2.5kg large muscle bump

    // Volume drop guard: second session had_reserve but lower volume (1200 < 1800) => NO bump
    const s2Drop: WorkoutSession = {
      ...s1,
      id: 'h2',
      ended_at: now - 1 * DAY,
      total_volume_kg: 1200,
      entries: [
        {
          ...s1.entries[0],
          id: 'e2',
          total_volume_kg: 1200,
          effort: 'had_reserve',
        },
      ],
    };
    const guarded = buildPrefilledDraft('barbell_flat_bench_press', [s1, s2Drop], {});
    expect(guarded.sets[1].weight).toBe(60);

    // Compound vs Isolation split & historical average volume
    expect(isCompoundExercise(EXERCISE_MAP['barbell_flat_bench_press'])).toBe(true);
    expect(isCompoundExercise(EXERCISE_MAP['pec_deck_fly'])).toBe(false);
    const avgInfo = getExerciseHistoricalAvgVolumeKg('barbell_flat_bench_press', [s1, s2Drop]);
    expect(avgInfo).toEqual({ avgKg: 1500, count: 2 });
  });
});

describe('5. Offline JSON Backup & Restore Validation', () => {
  it('round-trips full AppDataState and rejects malformed JSON safely', () => {
    const initial = createInitialAppState();
    initial.settings.character_id = 'bear';
    initial.settings.theme_id = 'theme_blue_orange';
    const json = serializeBackupJson(initial);
    const parsed = parseBackupJson(json);

    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.state.settings.character_id).toBe('bear');
      expect(parsed.state.settings.theme_id).toBe('theme_blue_orange');
    }

    const bad = parseBackupJson('{"invalid": true}');
    expect(bad.ok).toBe(false);
  });
});
