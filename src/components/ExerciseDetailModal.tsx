import { useMemo } from 'react';
import { Flag, Sliders, X } from 'lucide-react';
import { EXERCISES, MUSCLE_MAP } from '../data/registry';
import { cycleExercisePriority, getExercisePriority } from '../engine/dispatch';
import type {
  EquipmentDefinition,
  ExerciseDefinition,
  ExercisePriority,
  ExerciseUserPreference,
  ThemeConfig,
} from '../types/domain';
import { CharacterDiagram } from './CharacterDiagram';

export const PRIORITY_LABELS: Record<ExercisePriority, string> = {
  high: 'High',
  medium: 'Medium',
  low: 'Low',
};

interface ExerciseDetailModalProps {
  exercise: ExerciseDefinition;
  theme: ThemeConfig;
  characterId: string;
  svgMap: Record<string, string>;
  equipmentMap: Record<string, EquipmentDefinition>;
  prefs: Record<string, ExerciseUserPreference>;
  onSelectVariant?: (next: ExerciseDefinition) => void;
  onUpdateExercisePref: (exerciseId: string, patch: Partial<ExerciseUserPreference>) => void;
  onClose: () => void;
}

export function ExerciseDetailModal({
  exercise,
  theme,
  characterId,
  svgMap,
  equipmentMap,
  prefs,
  onSelectVariant,
  onUpdateExercisePref,
  onClose,
}: ExerciseDetailModalProps) {
  const variants = useMemo(
    () => EXERCISES.filter((e) => e.movement_pattern === exercise.movement_pattern),
    [exercise]
  );

  const pref = prefs[exercise.id];
  const priority = getExercisePriority(pref);
  const equipment = equipmentMap[exercise.equipment_id];

  const handleCyclePriority = () => {
    const next = cycleExercisePriority(priority);
    onUpdateExercisePref(exercise.id, {
      priority: next,
      deprioritized: next === 'low',
    });
  };

  return (
    <div className="modal-backdrop" style={{ zIndex: 100 }} onClick={onClose}>
      <div className="bottom-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="section-header" style={{ marginBottom: 0, alignItems: 'center' }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 17, fontWeight: 900, lineHeight: 1.25 }}>{exercise.names.zh}</div>
            <div className="muted" style={{ fontSize: 11 }}>{exercise.names.en}</div>
          </div>
          <button className="icon-btn-compact" aria-label="關閉動作詳情" onClick={onClose}>
            <X size={14} />
          </button>
        </div>

        {/* Tags & Cycling Priority */}
        <div className="chip-row" style={{ alignItems: 'center' }}>
          <button
            type="button"
            className={`badge priority-${priority}`}
            onClick={handleCyclePriority}
            aria-label="切換動作優先權"
            style={{ cursor: 'pointer', padding: '4px 10px' }}
          >
            <Flag size={11} /> Priority: {PRIORITY_LABELS[priority]}
          </button>
          <span className="badge">{equipment?.name ?? exercise.equipment_id}</span>
          <span className="badge">
            {exercise.is_unilateral ? '單邊交替（×2）' : '雙邊動作'}
          </span>
          <span className="badge">
            {exercise.load_type === 'external'
              ? '外加負重'
              : exercise.load_type === 'bodyweight'
                ? `自重 (${Math.round(exercise.bodyweight_ratio * 100)}%)`
                : `自重+外掛 (${Math.round(exercise.bodyweight_ratio * 100)}%)`}
          </span>
        </div>

        {/* Movement Pattern Equipment Variants Switcher */}
        {variants.length > 1 && onSelectVariant && (
          <div className="card-elevated">
            <div className="muted" style={{ fontSize: 11, fontWeight: 700, marginBottom: 6 }}>
              同動作模式「{exercise.movement_pattern_name}」器材變體：
            </div>
            <div className="chip-row">
              {variants.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  className={`chip ${v.id === exercise.id ? 'active' : ''}`}
                  onClick={() => onSelectVariant(v)}
                >
                  {equipmentMap[v.equipment_id]?.short_name ?? v.equipment_id} · {v.names.zh.slice(0, 8)}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Media Slot with Automatic Fallback to Mini Muscle Highlight SVG */}
        <div>
          {exercise.media.animation || exercise.media.start_image ? (
            <img
              src={exercise.media.animation || exercise.media.start_image}
              alt={exercise.names.zh}
              style={{ width: '100%', borderRadius: 12 }}
            />
          ) : (
            <div>
              <div className="muted" style={{ fontSize: 11, marginBottom: 4 }}>
                主訓練肌群（高亮）與協同輔助肌群解剖示意圖：
              </div>
              <CharacterDiagram
                characterId={characterId}
                svgMap={svgMap}
                theme={theme}
                highlightMuscles={exercise.muscles}
                compact
              />
            </div>
          )}
        </div>

        {/* Detailed Muscles & Weights */}
        <div className="card-elevated">
          <div style={{ fontWeight: 800, fontSize: 13, marginBottom: 6 }}>
            解剖學肌群權重分佈
          </div>
          <div className="chip-row">
            {exercise.muscles.map((m) => (
              <span
                key={m.muscle_id}
                className={`badge ${m.weight >= 0.9 ? 'badge-accent' : ''}`}
              >
                {MUSCLE_MAP[m.muscle_id]?.name_zh ?? m.muscle_id} × {m.weight}
              </span>
            ))}
          </div>
        </div>

        {/* Action Summary & Posture Focus */}
        <div className="card card-accent" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ fontWeight: 900, fontSize: 13, color: theme.accent_primary }}>
            動作簡述
          </div>
          <div style={{ fontSize: 13, fontWeight: 700, lineHeight: 1.5 }}>
            {exercise.mind_muscle_cue}
          </div>
          <div style={{ marginTop: 4, display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div className="muted" style={{ fontWeight: 700 }}>姿勢重點：</div>
            {exercise.quick_cues.map((c, idx) => (
              <div key={idx} style={{ fontSize: 12 }}>
                • {c}
              </div>
            ))}
          </div>
        </div>

        {/* Setup / Execution / Breathing / Nuances / Mistakes */}
        <div className="card-elevated" style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13, lineHeight: 1.55 }}>
          <div>
            <strong style={{ color: theme.accent_primary }}>起始擺位：</strong>
            {exercise.setup}
          </div>
          <div>
            <strong style={{ color: theme.accent_primary }}>執行軌跡與行程（ROM）：</strong>
            {exercise.execution}
          </div>
          <div>
            <strong style={{ color: theme.accent_primary }}>呼吸與核心穩固：</strong>
            {exercise.breathing}
          </div>
          <div>
            <strong style={{ color: theme.accent_primary }}>器材體感差異：</strong>
            {exercise.equipment_nuances}
          </div>
          <div>
            <strong style={{ color: theme.accent_secondary }}>常見錯誤與防傷警告：</strong>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 4 }}>
              {exercise.common_mistakes.map((err, i) => (
                <div key={i} style={{ fontSize: 12 }}>
                  {err}
                </div>
              ))}
            </div>
          </div>
          <div className="muted" style={{ fontSize: 11 }}>
            常見搜尋別名：{exercise.names.aliases.join('、')}
          </div>
        </div>

        {/* Personal Default Equipment Settings */}
        {equipment && equipment.adjustable_fields.length > 0 && (
          <div className="card-elevated" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ fontWeight: 800, fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Sliders size={14} color={theme.accent_primary} /> 個人預設器材設定值
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              {equipment.adjustable_fields.map((field) => {
                const val =
                  pref?.custom_settings?.[field.key] ??
                  exercise.default_settings[field.key] ??
                  field.default_value;
                return (
                  <label key={field.key}>
                    <div className="muted" style={{ fontSize: 11, marginBottom: 4 }}>
                      {field.label}
                    </div>
                    <select
                      className="select-field"
                      value={val}
                      onChange={(e) =>
                        onUpdateExercisePref(exercise.id, {
                          custom_settings: {
                            ...(exercise.default_settings ?? {}),
                            ...(pref?.custom_settings ?? {}),
                            [field.key]: e.target.value,
                          },
                        })
                      }
                    >
                      {field.options.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </label>
                );
              })}
            </div>
          </div>
        )}

        {/* Priority 3-stage cycle button (High -> Medium -> Low -> High) */}
        <button
          type="button"
          className={`btn btn-full priority-${priority}`}
          style={{ border: '1px solid' }}
          onClick={handleCyclePriority}
        >
          <Flag size={15} />
          推薦優先度 Priority：{PRIORITY_LABELS[priority]}（點擊切換 High / Medium / Low）
        </button>
      </div>
    </div>
  );
}
