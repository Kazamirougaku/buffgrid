import { useMemo, useState } from 'react';
import { BookOpen, ChevronRight, Flag, Search } from 'lucide-react';
import { BODY_PART_LABELS, EXERCISES, MUSCLE_MAP } from '../data/registry';
import { cycleExercisePriority, getExercisePriority } from '../engine/dispatch';
import type {
  EquipmentDefinition,
  ExerciseDefinition,
  ExerciseUserPreference,
  ThemeConfig,
} from '../types/domain';
import { ExerciseDetailModal, PRIORITY_LABELS } from './ExerciseDetailModal';

interface ExercisesTabProps {
  theme: ThemeConfig;
  characterId: string;
  svgMap: Record<string, string>;
  equipmentMap: Record<string, EquipmentDefinition>;
  prefs: Record<string, ExerciseUserPreference>;
  initialMuscleFilter: string | null;
  onClearMuscleFilter: () => void;
  onUpdateExercisePref: (exerciseId: string, patch: Partial<ExerciseUserPreference>) => void;
}

const BODY_PARTS: Array<{ key: 'all' | ExerciseDefinition['body_part']; label: string }> = [
  { key: 'all', label: '全部部位' },
  { key: 'chest', label: '胸部' },
  { key: 'back', label: '背部' },
  { key: 'shoulders', label: '肩部' },
  { key: 'arms', label: '手臂' },
  { key: 'glutes_legs', label: '臀腿' },
  { key: 'calves', label: '小腿' },
  { key: 'core', label: '核心' },
  { key: 'stretch', label: '伸展放鬆' },
];

export function ExercisesTab({
  theme,
  characterId,
  svgMap,
  equipmentMap,
  prefs,
  initialMuscleFilter,
  onClearMuscleFilter,
  onUpdateExercisePref,
}: ExercisesTabProps) {
  const [bodyPart, setBodyPart] = useState<'all' | ExerciseDefinition['body_part']>('all');
  const [query, setQuery] = useState('');
  const [selectedExercise, setSelectedExercise] = useState<ExerciseDefinition | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return EXERCISES.filter((ex) => {
      if (initialMuscleFilter) {
        const hitsMuscle = ex.muscles.some(
          (m) => m.muscle_id === initialMuscleFilter && m.weight >= 0.45
        );
        if (!hitsMuscle) return false;
      } else if (bodyPart !== 'all' && ex.body_part !== bodyPart) {
        return false;
      }

      if (!q) return true;
      const eqName = equipmentMap[ex.equipment_id]?.name.toLowerCase() ?? '';
      const propVal = Object.values(ex.default_settings ?? {}).join(' ').toLowerCase();
      return (
        ex.names.zh.toLowerCase().includes(q) ||
        ex.names.en.toLowerCase().includes(q) ||
        ex.names.aliases.some((a) => a.toLowerCase().includes(q)) ||
        eqName.includes(q) ||
        propVal.includes(q) ||
        ex.movement_pattern_name.toLowerCase().includes(q)
      );
    });
  }, [bodyPart, query, initialMuscleFilter, equipmentMap]);

  return (
    <>
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="section-header" style={{ marginBottom: 0 }}>
          <div className="section-title">
            <BookOpen size={16} color={theme.accent_primary} />
            參考書動作總覽（{EXERCISES.length} 動作）
          </div>
          {initialMuscleFilter && (
            <button className="badge badge-accent" onClick={onClearMuscleFilter}>
              篩選：{MUSCLE_MAP[initialMuscleFilter]?.short_name} ✕
            </button>
          )}
        </div>

        <div style={{ position: 'relative' }}>
          <Search
            size={15}
            style={{
              position: 'absolute',
              left: 12,
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--text-secondary)',
            }}
          />
          <input
            type="text"
            className="input-field"
            style={{ paddingLeft: 34 }}
            placeholder="搜尋動作、英文、道具（如 牧師椅、RDL、滾筒、牆壁）"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        {!initialMuscleFilter && (
          <div className="chip-row">
            {BODY_PARTS.map((bp) => (
              <button
                key={bp.key}
                className={`chip ${bodyPart === bp.key ? 'active' : ''}`}
                onClick={() => setBodyPart(bp.key)}
              >
                {bp.label}
              </button>
            ))}
          </div>
        )}
      </section>

      <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div className="muted" style={{ paddingLeft: 4 }}>
          共找到 {filtered.length} 個動作（點擊卡片檢視詳情，點擊 High / Medium / Low 可切換順位）
        </div>
        {filtered.map((ex) => {
          const eq = equipmentMap[ex.equipment_id];
          const primary = ex.muscles[0];
          const priority = getExercisePriority(prefs[ex.id]);
          const isStretch = ex.body_part === 'stretch';
          return (
            <div
              key={ex.id}
              className="card clickable-card"
              onClick={() => setSelectedExercise(ex)}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                opacity: !isStretch && priority === 'low' ? 0.65 : 1,
              }}
            >
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontWeight: 800, fontSize: 14 }}>{ex.names.zh}</div>
                <div className="muted" style={{ fontSize: 11, marginTop: 2 }}>
                  {ex.names.en}
                </div>
                <div className="chip-row" style={{ marginTop: 6 }}>
                  <span className="badge badge-accent">
                    {MUSCLE_MAP[primary?.muscle_id]?.short_name ?? BODY_PART_LABELS[ex.body_part]}
                  </span>
                  <span className="badge">
                    {isStretch ? (ex.default_settings?.prop ?? '伸展道具') : (eq?.short_name ?? ex.equipment_id)}
                  </span>
                  {isStretch ? (
                    <span className="badge">伸展</span>
                  ) : (
                    <button
                      type="button"
                      className={`badge priority-${priority}`}
                      style={{ cursor: 'pointer' }}
                      onClick={(e) => {
                        e.stopPropagation();
                        const next = cycleExercisePriority(priority);
                        onUpdateExercisePref(ex.id, {
                          priority: next,
                          deprioritized: next === 'low',
                        });
                      }}
                    >
                      <Flag size={10} /> {PRIORITY_LABELS[priority]}
                    </button>
                  )}
                </div>
              </div>
              <ChevronRight size={18} color="var(--text-secondary)" />
            </div>
          );
        })}
      </section>

      {selectedExercise && (
        <ExerciseDetailModal
          exercise={selectedExercise}
          theme={theme}
          characterId={characterId}
          svgMap={svgMap}
          equipmentMap={equipmentMap}
          prefs={prefs}
          onSelectVariant={(next) => setSelectedExercise(next)}
          onUpdateExercisePref={onUpdateExercisePref}
          onClose={() => setSelectedExercise(null)}
        />
      )}
    </>
  );
}
