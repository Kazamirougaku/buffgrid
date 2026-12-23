import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  ChevronRight,
  Play,
  Search,
  Sliders,
  X,
} from 'lucide-react';
import {
  BODY_PART_LABELS,
  EQUIPMENT_MAP,
  EXERCISES,
  MUSCLE_MAP,
} from '../data/registry';
import type {
  ExerciseDefinition,
  ExerciseUserPreference,
  ThemeConfig,
} from '../types/domain';
import { CharacterDiagram } from './CharacterDiagram';

interface ExercisesTabProps {
  theme: ThemeConfig;
  characterId: string;
  svgMap: Record<string, string>;
  prefs: Record<string, ExerciseUserPreference>;
  initialMuscleFilter: string | null;
  onClearMuscleFilter: () => void;
  onUpdateExercisePref: (exerciseId: string, patch: Partial<ExerciseUserPreference>) => void;
  onStartSingleExercise: (exercise: ExerciseDefinition) => void;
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
];

export function ExercisesTab({
  theme,
  characterId,
  svgMap,
  prefs,
  initialMuscleFilter,
  onClearMuscleFilter,
  onUpdateExercisePref,
  onStartSingleExercise,
}: ExercisesTabProps) {
  const [bodyPart, setBodyPart] = useState<'all' | ExerciseDefinition['body_part']>('all');
  const [query, setQuery] = useState('');
  const [selectedExercise, setSelectedExercise] = useState<ExerciseDefinition | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return EXERCISES.filter((ex) => {
      if (initialMuscleFilter) {
        const hitsMuscle = ex.muscles.some((m) => m.muscle_id === initialMuscleFilter && m.weight >= 0.45);
        if (!hitsMuscle) return false;
      } else if (bodyPart !== 'all' && ex.body_part !== bodyPart) {
        return false;
      }

      if (!q) return true;
      const eqName = EQUIPMENT_MAP[ex.equipment_id]?.name.toLowerCase() ?? '';
      return (
        ex.names.zh.toLowerCase().includes(q) ||
        ex.names.en.toLowerCase().includes(q) ||
        ex.names.aliases.some((a) => a.toLowerCase().includes(q)) ||
        eqName.includes(q) ||
        ex.movement_pattern_name.toLowerCase().includes(q)
      );
    });
  }, [bodyPart, query, initialMuscleFilter]);

  const variants = useMemo(() => {
    if (!selectedExercise) return [];
    return EXERCISES.filter((e) => e.movement_pattern === selectedExercise.movement_pattern);
  }, [selectedExercise]);

  const selectedPref = selectedExercise ? prefs[selectedExercise.id] : undefined;
  const selectedEquipment = selectedExercise ? EQUIPMENT_MAP[selectedExercise.equipment_id] : undefined;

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
            placeholder="搜尋中文名、英文學名、別名（如 RDL、臉拉、上斜）"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        {!initialMuscleFilter && (
          <div className="chip-scroll">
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
          共找到 {filtered.length} 個參考書動作（點擊閱讀 15 欄位教學與器材變體）
        </div>
        {filtered.map((ex) => {
          const eq = EQUIPMENT_MAP[ex.equipment_id];
          const primary = ex.muscles[0];
          const isDeprioritized = prefs[ex.id]?.deprioritized ?? false;
          return (
            <div
              key={ex.id}
              className="card"
              onClick={() => setSelectedExercise(ex)}
              style={{
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                opacity: isDeprioritized ? 0.65 : 1,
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
                  <span className="badge">{eq?.short_name}</span>
                  <span className="badge">{ex.difficulty}</span>
                  {isDeprioritized && <span className="badge badge-warn">優先度已降權</span>}
                </div>
              </div>
              <ChevronRight size={18} color="var(--text-secondary)" />
            </div>
          );
        })}
      </section>

      {/* 15-Field Reference Book Detail Sheet */}
      {selectedExercise && (
        <div className="modal-backdrop" onClick={() => setSelectedExercise(null)}>
          <div className="bottom-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="section-header" style={{ marginBottom: 0 }}>
              <div>
                <div style={{ fontSize: 17, fontWeight: 900 }}>{selectedExercise.names.zh}</div>
                <div className="muted">{selectedExercise.names.en}</div>
              </div>
              <button className="icon-btn" onClick={() => setSelectedExercise(null)}>
                <X size={18} />
              </button>
            </div>

            {/* Aliases + Tags */}
            <div className="chip-row">
              <span className="badge badge-accent">{selectedExercise.difficulty}</span>
              <span className="badge">{selectedEquipment?.name}</span>
              <span className="badge">
                {selectedExercise.is_unilateral ? '單邊交替（×2）' : '雙邊動作'}
              </span>
              <span className="badge">
                {selectedExercise.load_type === 'external'
                  ? '外加負重'
                  : selectedExercise.load_type === 'bodyweight'
                    ? `自重 (${Math.round(selectedExercise.bodyweight_ratio * 100)}%)`
                    : `自重+外掛 (${Math.round(selectedExercise.bodyweight_ratio * 100)}%)`}
              </span>
            </div>

            {/* Movement Pattern Equipment Variants Switcher */}
            {variants.length > 1 && (
              <div className="card-elevated">
                <div className="muted" style={{ fontSize: 11, fontWeight: 700, marginBottom: 6 }}>
                  🔄 同動作模式「{selectedExercise.movement_pattern_name}」器材變體（各自獨立紀錄歷史）：
                </div>
                <div className="chip-row">
                  {variants.map((v) => (
                    <button
                      key={v.id}
                      className={`chip ${v.id === selectedExercise.id ? 'active' : ''}`}
                      onClick={() => setSelectedExercise(v)}
                    >
                      {EQUIPMENT_MAP[v.equipment_id]?.short_name ?? v.equipment_id} · {v.names.zh.slice(0, 8)}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Media Slot with Automatic Fallback to Mini Muscle Highlight SVG */}
            <div>
              {selectedExercise.media.animation || selectedExercise.media.start_image ? (
                <img
                  src={selectedExercise.media.animation || selectedExercise.media.start_image}
                  alt={selectedExercise.names.zh}
                  style={{ width: '100%', borderRadius: 12 }}
                />
              ) : (
                <div>
                  <div className="muted" style={{ fontSize: 11, marginBottom: 4 }}>
                    🎯 主訓練肌群（高亮金）與協同輔助肌群（橘紅）解剖示意圖：
                  </div>
                  <CharacterDiagram
                    characterId={characterId}
                    svgMap={svgMap}
                    theme={theme}
                    highlightMuscles={selectedExercise.muscles}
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
                {selectedExercise.muscles.map((m) => (
                  <span
                    key={m.muscle_id}
                    className={`badge ${m.weight >= 0.9 ? 'badge-accent' : ''}`}
                  >
                    {MUSCLE_MAP[m.muscle_id]?.name_zh ?? m.muscle_id} × {m.weight}
                  </span>
                ))}
              </div>
            </div>

            {/* Mind-Muscle Cue & 3 Quick Cues */}
            <div className="card card-accent" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ fontWeight: 900, fontSize: 13, color: theme.accent_primary }}>
                ⚡ 一句話發力意念
              </div>
              <div style={{ fontSize: 13, fontWeight: 700, lineHeight: 1.5 }}>
                {selectedExercise.mind_muscle_cue}
              </div>
              <div style={{ marginTop: 4, display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div className="muted" style={{ fontWeight: 700 }}>3 點極速口訣：</div>
                {selectedExercise.quick_cues.map((c, idx) => (
                  <div key={idx} style={{ fontSize: 12 }}>
                    • {c}
                  </div>
                ))}
              </div>
            </div>

            {/* Setup / Execution / Breathing / Nuances */}
            <div className="card-elevated" style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13, lineHeight: 1.55 }}>
              <div>
                <strong style={{ color: theme.accent_primary }}>起始擺位：</strong>
                {selectedExercise.setup}
              </div>
              <div>
                <strong style={{ color: theme.accent_primary }}>執行軌跡與行程（ROM）：</strong>
                {selectedExercise.execution}
              </div>
              <div>
                <strong style={{ color: theme.accent_primary }}>呼吸與核心穩固：</strong>
                {selectedExercise.breathing}
              </div>
              <div>
                <strong style={{ color: theme.accent_primary }}>器材體感差異：</strong>
                {selectedExercise.equipment_nuances}
              </div>
              <div>
                <strong style={{ color: theme.accent_secondary }}>常見錯誤與防傷警告：</strong>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 4 }}>
                  {selectedExercise.common_mistakes.map((err, i) => (
                    <div key={i} style={{ fontSize: 12 }}>
                      {err}
                    </div>
                  ))}
                </div>
              </div>
              <div className="muted" style={{ fontSize: 11 }}>
                常見搜尋別名：{selectedExercise.names.aliases.join('、')}
              </div>
            </div>

            {/* Personal Default Equipment Settings */}
            {selectedEquipment && selectedEquipment.adjustable_fields.length > 0 && (
              <div className="card-elevated" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ fontWeight: 800, fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Sliders size={14} color={theme.accent_primary} /> 個人預設器材設定值
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  {selectedEquipment.adjustable_fields.map((field) => {
                    const val =
                      selectedPref?.custom_settings?.[field.key] ??
                      selectedExercise.default_settings[field.key] ??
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
                            onUpdateExercisePref(selectedExercise.id, {
                              custom_settings: {
                                ...(selectedExercise.default_settings ?? {}),
                                ...(selectedPref?.custom_settings ?? {}),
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

            {/* Deprioritize Switch (No Blacklist!) + Start Now */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button
                className={`btn btn-full ${selectedPref?.deprioritized ? 'btn-danger' : 'btn-secondary'}`}
                onClick={() =>
                  onUpdateExercisePref(selectedExercise.id, {
                    deprioritized: !(selectedPref?.deprioritized ?? false),
                  })
                }
              >
                <AlertTriangle size={15} />
                {selectedPref?.deprioritized
                  ? '已標註：難度過高／推薦優先度降權（點此恢復正常排序）'
                  : '標註難度過高／降低自動推薦優先度（不封鎖黑名單）'}
              </button>

              <button
                className="btn btn-primary btn-full"
                onClick={() => {
                  const target = selectedExercise;
                  setSelectedExercise(null);
                  onStartSingleExercise(target);
                }}
              >
                <Play size={16} /> 立即開練此動作
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
