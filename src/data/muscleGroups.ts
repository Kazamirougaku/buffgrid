import type { MuscleDefinition } from '../types/domain';

export type MuscleUiGroupId = 'shoulder_neck' | 'chest_abs' | 'back' | 'glutes_legs' | 'arms';

export interface MuscleUiGroupDef {
  id: MuscleUiGroupId;
  label: string;
  muscleIds: string[];
}

export const MUSCLE_UI_GROUPS: MuscleUiGroupDef[] = [
  {
    id: 'shoulder_neck',
    label: '肩頸',
    muscleIds: [
      'trapezius_upper',
      'deltoid_anterior',
      'deltoid_lateral',
      'deltoid_posterior',
      'rotator_cuff',
    ],
  },
  {
    id: 'chest_abs',
    label: '胸腹',
    muscleIds: [
      'pec_clavicular',
      'pec_sternocostal',
      'serratus_anterior',
      'rectus_abdominis',
      'obliques',
      'transverse_abdominis',
      'quadratus_lumborum',
      'iliopsoas',
    ],
  },
  {
    id: 'back',
    label: '後背',
    muscleIds: [
      'latissimus_dorsi',
      'trapezius_mid_lower',
      'erector_spinae',
      'teres_major',
      'rhomboids',
    ],
  },
  {
    id: 'glutes_legs',
    label: '臀腿',
    muscleIds: [
      'gluteus_maximus',
      'gluteus_medius',
      'hamstrings',
      'rectus_femoris',
      'vastus_group',
      'hip_adductors',
      'gastrocnemius',
      'soleus',
      'tibialis_anterior',
    ],
  },
  {
    id: 'arms',
    label: '手臂',
    muscleIds: [
      'biceps_long_head',
      'biceps_short_head',
      'brachialis',
      'triceps_long_head',
      'triceps_lateral_medial',
      'brachioradialis',
      'forearm_flexors',
      'forearm_extensors',
    ],
  },
];

const MUSCLE_TO_GROUP: Record<string, MuscleUiGroupId> = {};
for (const g of MUSCLE_UI_GROUPS) {
  for (const mId of g.muscleIds) {
    MUSCLE_TO_GROUP[mId] = g.id;
  }
}

export function getMuscleUiGroup(muscleOrId: MuscleDefinition | string): MuscleUiGroupId {
  const id = typeof muscleOrId === 'string' ? muscleOrId : muscleOrId.id;
  return MUSCLE_TO_GROUP[id] ?? 'back';
}
