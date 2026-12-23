import musclesJson from '../../data/muscles.json';
import characterManifest from '../../assets/characters/manifest.json';
import type {
  CharacterDefinition,
  EquipmentDefinition,
  ExerciseDefinition,
  GymProfile,
  MuscleDefinition,
  ThemeConfig,
  UserSettings,
  WorkoutSession,
} from '../types/domain';

const themeModules = import.meta.glob<{ default: ThemeConfig }>('../../data/themes/*.json', {
  eager: true,
});
const equipmentModules = import.meta.glob<{ default: EquipmentDefinition[] }>(
  '../../data/equipment/*.json',
  { eager: true }
);
const exerciseModules = import.meta.glob<{ default: ExerciseDefinition[] }>(
  '../../data/exercises/*.json',
  { eager: true }
);
const characterSvgModules = import.meta.glob<string>('../../assets/characters/*.svg', {
  query: '?raw',
  import: 'default',
  eager: true,
});

export const MUSCLES: MuscleDefinition[] = musclesJson as MuscleDefinition[];

export const MUSCLE_MAP: Record<string, MuscleDefinition> = Object.fromEntries(
  MUSCLES.map((m) => [m.id, m])
);

export const THEMES: ThemeConfig[] = Object.values(themeModules)
  .map((mod) => mod.default)
  .sort((a, b) => {
    const order = [
      'theme_black_gold',
      'theme_blue_orange',
      'theme_black_neon_green',
      'theme_blue_neon_green',
    ];
    const ia = order.indexOf(a.id);
    const ib = order.indexOf(b.id);
    if (ia !== -1 && ib !== -1) return ia - ib;
    return a.id.localeCompare(b.id);
  });

export const THEME_MAP: Record<string, ThemeConfig> = Object.fromEntries(
  THEMES.map((t) => [t.id, t])
);

export const EQUIPMENT_LIST: EquipmentDefinition[] = Object.values(equipmentModules).flatMap(
  (mod) => mod.default
);

export const EQUIPMENT_MAP: Record<string, EquipmentDefinition> = Object.fromEntries(
  EQUIPMENT_LIST.map((eq) => [eq.id, eq])
);

export const EXERCISES: ExerciseDefinition[] = Object.values(exerciseModules).flatMap(
  (mod) => mod.default
);

export const EXERCISE_MAP: Record<string, ExerciseDefinition> = Object.fromEntries(
  EXERCISES.map((ex) => [ex.id, ex])
);

export const CHARACTERS: CharacterDefinition[] = characterManifest as CharacterDefinition[];

export const CHARACTER_SVG_MAP: Record<string, string> = {};
for (const char of CHARACTERS) {
  const matchKey = Object.keys(characterSvgModules).find((k) => k.endsWith(`/${char.svg_file}`));
  if (matchKey) {
    CHARACTER_SVG_MAP[char.id] = characterSvgModules[matchKey];
  }
}

export const BODY_PART_LABELS: Record<ExerciseDefinition['body_part'], string> = {
  chest: '胸部',
  back: '背部',
  shoulders: '肩部',
  arms: '手臂與前臂',
  glutes_legs: '臀腿',
  calves: '小腿',
  core: '核心與穩定',
  stretch: '伸展放鬆',
};

export const DEFAULT_SETTINGS: UserSettings = {
  theme_id: 'theme_black_gold',
  character_id: 'lycan',
  active_gym_id: 'commercial_full',
  bodyweight_kg: 72,
  barbell_weight_kg: 20,
  available_plates_kg: [25, 20, 15, 10, 5, 2.5, 1.25],
  auto_start_rest_timer: true,
};

export const DEFAULT_GYMS: GymProfile[] = [
  {
    id: 'commercial_full',
    name: '大型商業健身房（全配）',
    note: '滑輪、自由重量與各部位固定機械齊全',
    equipment_stock: Object.fromEntries(
      EQUIPMENT_LIST.map((eq) => [
        eq.id,
        eq.id === 'dumbbell' || eq.id === 'cable_station' || eq.id === 'barbell' ? 3 : 2,
      ])
    ) as GymProfile['equipment_stock'],
  },
  {
    id: 'community_basic',
    name: '社區／居家簡易健身房',
    note: '以啞鈴、滑輪、單雙槓架與基礎槓鈴為主',
    equipment_stock: Object.fromEntries(
      EQUIPMENT_LIST.map((eq) => {
        const available: Record<string, 0 | 1 | 2 | 3> = {
          dumbbell: 3,
          cable_station: 1,
          barbell: 1,
          ez_bar: 1,
          kettlebell: 2,
          pullup_dip_rack: 1,
          roman_chair_mat: 2,
          lat_pulldown_machine: 1,
          leg_extension_machine: 1,
          leg_curl_machine: 1,
        };
        return [eq.id, available[eq.id] ?? 0];
      })
    ) as GymProfile['equipment_stock'],
  },
];

/**
 * Generates realistic sample sessions so users can test recovery colors,
 * 30-day rolling baselines, idle overdue glow, and history analytics in 1 click.
 */
export function createSampleSessions(now = Date.now()): WorkoutSession[] {
  const hour = 3600_000;
  const day = 24 * hour;

  // Session 1: 18 hours ago — Push focus (Chest & Anterior Delt fatigued, Triceps partially drained)
  const s1Time = now - 18 * hour;
  // Session 2: 52 hours ago — Pull focus (Lats/Traps recovering ~72%, Biceps ~100%)
  const s2Time = now - 52 * hour;
  // Session 3: 6 days ago — Leg day (Now 100% recovered AND overdue idle > 72h -> Idle Glow!)
  const s3Time = now - 6 * day;

  return [
    {
      id: 'sample_session_legs',
      gym_id: 'commercial_full',
      gym_name: '大型商業健身房（全配）',
      started_at: s3Time - 55 * 60_000,
      ended_at: s3Time,
      total_volume_kg: 6820,
      entries: [
        {
          id: 'se_leg_1',
          exercise_id: 'barbell_back_squat',
          unit: 'kg',
          equipment_settings: { rack_height: '深蹲／肩推位', bench_angle: '無椅(站姿)' },
          sets: [
            { id: 'w1', is_warmup: true, weight: 60, reps: 8, completed: true },
            { id: 'f1', is_warmup: false, weight: 90, reps: 8, completed: true },
            { id: 'f2', is_warmup: false, weight: 90, reps: 8, completed: true },
            { id: 'f3', is_warmup: false, weight: 90, reps: 8, completed: true },
          ],
          effort: 'had_reserve',
          total_volume_kg: 2160,
          completed_at: s3Time - 35 * 60_000,
        },
        {
          id: 'se_leg_2',
          exercise_id: 'barbell_romanian_deadlift',
          unit: 'kg',
          equipment_settings: { rack_height: '膝上防墜位', bench_angle: '無椅(站姿)' },
          sets: [
            { id: 'f4', is_warmup: false, weight: 80, reps: 10, completed: true },
            { id: 'f5', is_warmup: false, weight: 80, reps: 10, completed: true },
            { id: 'f6', is_warmup: false, weight: 80, reps: 10, completed: true },
          ],
          effort: 'just_right',
          total_volume_kg: 2400,
          completed_at: s3Time - 20 * 60_000,
        },
        {
          id: 'se_leg_3',
          exercise_id: 'leg_extension_seated',
          unit: 'kg',
          equipment_settings: { backrest: '3格(標準)', ankle_pad: '標準' },
          sets: [
            { id: 'f7', is_warmup: false, weight: 55, reps: 12, completed: true },
            { id: 'f8', is_warmup: false, weight: 55, reps: 12, completed: true },
            { id: 'f9', is_warmup: false, weight: 55, reps: 12, completed: true },
          ],
          effort: 'just_right',
          total_volume_kg: 1980,
          completed_at: s3Time - 10 * 60_000,
        },
        {
          id: 'se_leg_4',
          exercise_id: 'standing_calf_raise_machine',
          unit: 'kg',
          equipment_settings: { mode: '站姿直腿', pad_height: '3格(標準)' },
          sets: [
            { id: 'f10', is_warmup: false, weight: 70, reps: 15, completed: true },
            { id: 'f11', is_warmup: false, weight: 70, reps: 15, completed: true },
          ],
          effort: 'had_reserve',
          total_volume_kg: 2100,
          completed_at: s3Time,
        },
      ],
      muscle_volumes_kg: {
        vastus_group: 3942,
        rectus_femoris: 3060,
        gluteus_maximus: 3996,
        hamstrings: 3156,
        hip_adductors: 2592,
        erector_spinae: 3084,
        gastrocnemius: 2100,
        soleus: 1155,
      },
      muscle_drain_pct: {
        vastus_group: 88,
        rectus_femoris: 92,
        gluteus_maximus: 82,
        hamstrings: 85,
        hip_adductors: 75,
        erector_spinae: 78,
        gastrocnemius: 74,
        soleus: 52,
      },
    },
    {
      id: 'sample_session_pull',
      gym_id: 'commercial_full',
      gym_name: '大型商業健身房（全配）',
      started_at: s2Time - 45 * 60_000,
      ended_at: s2Time,
      total_volume_kg: 4680,
      entries: [
        {
          id: 'se_pull_1',
          exercise_id: 'lat_pulldown_wide',
          unit: 'kg',
          equipment_settings: { grip_bar: '寬握長桿', thigh_pad: '3格(標準)' },
          sets: [
            { id: 'p1', is_warmup: false, weight: 60, reps: 10, completed: true },
            { id: 'p2', is_warmup: false, weight: 60, reps: 10, completed: true },
            { id: 'p3', is_warmup: false, weight: 60, reps: 10, completed: true },
          ],
          effort: 'just_right',
          total_volume_kg: 1800,
          completed_at: s2Time - 30 * 60_000,
        },
        {
          id: 'se_pull_2',
          exercise_id: 'seated_cable_row_v_grip',
          unit: 'kg',
          equipment_settings: { attachment: '窄對握V把', torso_angle: '直立微前傾' },
          sets: [
            { id: 'p4', is_warmup: false, weight: 65, reps: 10, completed: true },
            { id: 'p5', is_warmup: false, weight: 65, reps: 10, completed: true },
            { id: 'p6', is_warmup: false, weight: 65, reps: 10, completed: true },
          ],
          effort: 'just_right',
          total_volume_kg: 1950,
          completed_at: s2Time - 15 * 60_000,
        },
        {
          id: 'se_pull_3',
          exercise_id: 'cable_face_pull',
          unit: 'kg',
          equipment_settings: { pulley_height: '高', attachment: '長繩(三頭繩)' },
          sets: [
            { id: 'p7', is_warmup: false, weight: 22.5, reps: 14, completed: true },
            { id: 'p8', is_warmup: false, weight: 22.5, reps: 14, completed: true },
            { id: 'p9', is_warmup: false, weight: 22.5, reps: 14, completed: true },
          ],
          effort: 'had_reserve',
          total_volume_kg: 945,
          completed_at: s2Time,
        },
      ],
      muscle_volumes_kg: {
        latissimus_dorsi: 3750,
        teres_major: 1530,
        trapezius_mid_lower: 3216,
        rhomboids: 3028,
        deltoid_posterior: 850,
        rotator_cuff: 945,
      },
      muscle_drain_pct: {
        latissimus_dorsi: 90,
        teres_major: 82,
        trapezius_mid_lower: 84,
        rhomboids: 80,
        deltoid_posterior: 68,
        rotator_cuff: 72,
      },
    },
    {
      id: 'sample_session_push',
      gym_id: 'commercial_full',
      gym_name: '大型商業健身房（全配）',
      started_at: s1Time - 40 * 60_000,
      ended_at: s1Time,
      total_volume_kg: 4410,
      entries: [
        {
          id: 'se_push_1',
          exercise_id: 'barbell_flat_bench_press',
          unit: 'kg',
          equipment_settings: { rack_height: '臥推位', bench_angle: '平板 0°' },
          sets: [
            { id: 'c0', is_warmup: true, weight: 40, reps: 10, completed: true },
            { id: 'c1', is_warmup: false, weight: 70, reps: 8, completed: true },
            { id: 'c2', is_warmup: false, weight: 70, reps: 8, completed: true },
            { id: 'c3', is_warmup: false, weight: 70, reps: 8, completed: true },
          ],
          effort: 'just_right',
          total_volume_kg: 1680,
          completed_at: s1Time - 25 * 60_000,
        },
        {
          id: 'se_push_2',
          exercise_id: 'dumbbell_incline_bench_press',
          unit: 'kg',
          equipment_settings: { bench_angle: '上斜 30°', seat_notch: '1格微抬' },
          sets: [
            { id: 'c4', is_warmup: false, weight: 44, reps: 10, completed: true },
            { id: 'c5', is_warmup: false, weight: 44, reps: 10, completed: true },
            { id: 'c6', is_warmup: false, weight: 44, reps: 10, completed: true },
          ],
          effort: 'had_reserve',
          total_volume_kg: 1320,
          completed_at: s1Time - 10 * 60_000,
        },
        {
          id: 'se_push_3',
          exercise_id: 'cable_triceps_rope_pushdown',
          unit: 'kg',
          equipment_settings: { pulley_height: '高', attachment: '長繩(三頭繩)' },
          sets: [
            { id: 'c7', is_warmup: false, weight: 25, reps: 12, completed: true },
            { id: 'c8', is_warmup: false, weight: 25, reps: 12, completed: true },
            { id: 'c9', is_warmup: false, weight: 25, reps: 12, completed: true },
          ],
          effort: 'just_right',
          total_volume_kg: 900,
          completed_at: s1Time,
        },
      ],
      muscle_volumes_kg: {
        pec_sternocostal: 2340,
        pec_clavicular: 2076,
        deltoid_anterior: 1716,
        triceps_lateral_medial: 2268,
        triceps_long_head: 1044,
      },
      muscle_drain_pct: {
        pec_sternocostal: 85,
        pec_clavicular: 88,
        deltoid_anterior: 82,
        triceps_lateral_medial: 90,
        triceps_long_head: 74,
      },
    },
  ];
}
