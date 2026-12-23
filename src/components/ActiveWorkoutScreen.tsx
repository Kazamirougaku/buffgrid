import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  CornerDownLeft,
  Dumbbell,
  Info,
  Lightbulb,
  Minus,
  Play,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { EXERCISE_MAP } from '../data/registry';
import { getExerciseHistoricalAvgVolumeKg } from '../engine/dispatch';
import {
  computeEntryVolumeKg,
  computePlatesPerSide,
  convertWeightBetweenUnits,
  roundHalf,
  toKg,
} from '../engine/units';
import { useWakeLock } from '../hooks/useWakeLock';
import type {
  ActiveExerciseDraft,
  ActiveWorkoutState,
  EffortRating,
  EquipmentDefinition,
  ExerciseDefinition,
  ExerciseUserPreference,
  ThemeConfig,
  UserSettings,
  WeightUnit,
  WorkoutSession,
} from '../types/domain';
import { ExerciseDetailModal } from './ExerciseDetailModal';

interface ActiveWorkoutScreenProps {
  theme: ThemeConfig;
  settings: UserSettings;
  characterId: string;
  svgMap: Record<string, string>;
  equipmentMap: Record<string, EquipmentDefinition>;
  prefs: Record<string, ExerciseUserPreference>;
  sessions: WorkoutSession[];
  activeWorkout: ActiveWorkoutState;
  onUpdateDraft: (index: 0 | 1, nextDraft: ActiveExerciseDraft) => void;
  onUpdateExercisePref: (exerciseId: string, patch: Partial<ExerciseUserPreference>) => void;
  onSwitchTab: (index: 0 | 1) => void;
  onResetRestTimer: () => void;
  onSaveDraftAndReturn: () => void;
  onBackToDispatch: () => void;
  onFinishWorkoutSession: () => void;
}

function formatDurationMMSS(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function ActiveWorkoutScreen({
  theme,
  settings,
  characterId,
  svgMap,
  equipmentMap,
  prefs,
  sessions,
  activeWorkout,
  onUpdateDraft,
  onUpdateExercisePref,
  onSwitchTab,
  onResetRestTimer,
  onSaveDraftAndReturn,
  onBackToDispatch,
  onFinishWorkoutSession,
}: ActiveWorkoutScreenProps) {
  const wakeLock = useWakeLock(true);
  const [now, setNow] = useState(() => Date.now());
  const [showCues, setShowCues] = useState(false);
  const [bookExercise, setBookExercise] = useState<ExerciseDefinition | null>(null);
  const [showPlateCalc, setShowPlateCalc] = useState(false);
  const [plateTargetInput, setPlateTargetInput] = useState<string>('');
  const [plateBarWeight, setPlateBarWeight] = useState<number>(settings.barbell_weight_kg);

  // Timestamp-based tick so iOS backgrounding never freezes elapsed or rest seconds
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 500);
    const onVis = () => setNow(Date.now());
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  const isSuperset = activeWorkout.active_drafts.length === 2;
  const tabIndex: 0 | 1 = isSuperset ? activeWorkout.active_tab_index : 0;
  const currentDraft = activeWorkout.active_drafts[tabIndex] ?? activeWorkout.active_drafts[0];
  const exercise = currentDraft ? EXERCISE_MAP[currentDraft.exercise_id] : undefined;
  const equipment = exercise ? equipmentMap[exercise.equipment_id] : undefined;

  const sessionElapsed = formatDurationMMSS(now - activeWorkout.started_at);
  const isTimerRunning = activeWorkout.rest_timer_started_at !== null;
  const restElapsed = isTimerRunning
    ? formatDurationMMSS(now - activeWorkout.rest_timer_started_at!)
    : '00:00';

  const currentVolumeKg = useMemo(() => {
    if (!currentDraft || !exercise) return 0;
    return computeEntryVolumeKg(
      currentDraft.sets,
      currentDraft.unit,
      exercise,
      settings.bodyweight_kg
    );
  }, [currentDraft, exercise, settings.bodyweight_kg]);

  const historicalAvg = useMemo(() => {
    if (!exercise) return null;
    return getExerciseHistoricalAvgVolumeKg(exercise.id, sessions);
  }, [exercise, sessions]);

  const volumeDeltaKg = useMemo(() => {
    if (!historicalAvg) return null;
    return Math.round((currentVolumeKg - historicalAvg.avgKg) * 10) / 10;
  }, [currentVolumeKg, historicalAvg]);

  const plateBreakdown = useMemo(() => {
    const num = parseFloat(plateTargetInput);
    const targetKg = Number.isFinite(num)
      ? currentDraft?.unit === 'lb'
        ? toKg(num, 'lb')
        : num
      : 0;
    return computePlatesPerSide(targetKg, plateBarWeight, settings.available_plates_kg);
  }, [plateTargetInput, plateBarWeight, settings.available_plates_kg, currentDraft?.unit]);

  if (!currentDraft || !exercise) {
    return null;
  }

  const updateSet = (
    setId: string,
    patch: Partial<{ weight: number; reps: number; completed: boolean }>
  ) => {
    const nextSets = currentDraft.sets.map((s) => (s.id === setId ? { ...s, ...patch } : s));
    onUpdateDraft(tabIndex, { ...currentDraft, sets: nextSets });

    if (patch.completed === true && settings.auto_start_rest_timer) {
      onResetRestTimer();
    }
  };

  const toggleUnit = () => {
    const nextUnit: WeightUnit = currentDraft.unit === 'kg' ? 'lb' : 'kg';
    const nextSets = currentDraft.sets.map((s) => ({
      ...s,
      weight: convertWeightBetweenUnits(s.weight, currentDraft.unit, nextUnit),
    }));
    onUpdateDraft(tabIndex, { ...currentDraft, unit: nextUnit, sets: nextSets });
  };

  const addWorkingSet = () => {
    const working = currentDraft.sets.filter((s) => !s.is_warmup);
    const last = working[working.length - 1] ?? currentDraft.sets[currentDraft.sets.length - 1];
    const nextSet = {
      id: `s_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      is_warmup: false,
      weight: last ? last.weight : 20,
      reps: last ? last.reps : 10,
      completed: false,
    };
    onUpdateDraft(tabIndex, { ...currentDraft, sets: [...currentDraft.sets, nextSet] });
  };

  const removeLastWorkingSet = () => {
    const workingIndices = currentDraft.sets
      .map((s, i) => (!s.is_warmup ? i : -1))
      .filter((i) => i !== -1);
    if (workingIndices.length <= 1) return;
    const removeIdx = workingIndices[workingIndices.length - 1];
    const nextSets = currentDraft.sets.filter((_, i) => i !== removeIdx);
    onUpdateDraft(tabIndex, { ...currentDraft, sets: nextSets });
  };

  const updateEquipmentSetting = (key: string, value: string) => {
    onUpdateDraft(tabIndex, {
      ...currentDraft,
      equipment_settings: {
        ...currentDraft.equipment_settings,
        [key]: value,
      },
    });
  };

  const updateEffort = (effort: EffortRating) => {
    onUpdateDraft(tabIndex, { ...currentDraft, effort });
  };

  const openPlateCalculator = () => {
    const firstWorking = currentDraft.sets.find((s) => !s.is_warmup);
    setPlateTargetInput(String(firstWorking?.weight ?? 60));
    setPlateBarWeight(equipment?.default_bar_weight_kg ?? settings.barbell_weight_kg);
    setShowPlateCalc(true);
  };

  const hasAnyCompletedWorking = activeWorkout.active_drafts.some((d) =>
    d.sets.some((s) => !s.is_warmup && s.completed)
  );

  return (
    <div className="workout-screen">
      {/* Top Status Bar */}
      <header className="workout-topbar">
        <button
          className="btn btn-secondary btn-sm"
          onClick={onBackToDispatch}
          aria-label="返回機台選單"
        >
          <ArrowLeft size={15} /> 機台選單
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span
            style={{
              fontVariantNumeric: 'tabular-nums',
              fontSize: 13,
              fontWeight: 800,
              color: 'var(--text-secondary)',
            }}
          >
            ⏱ {sessionElapsed}
          </span>
          <button
            className={`wake-pill ${wakeLock.status === 'active' ? 'active' : 'warn'}`}
            onClick={wakeLock.retry}
            title={wakeLock.message || '螢幕恆亮已啟用'}
          >
            <Lightbulb size={12} />
            {wakeLock.status === 'active' ? '恆亮' : '恆亮待命'}
          </button>
        </div>

        <button className="btn btn-danger btn-sm" onClick={onFinishWorkoutSession}>
          結束訓練
        </button>
      </header>

      {/* Low-power / Wake Lock fallback gentle notice */}
      {wakeLock.status === 'failed' && wakeLock.message && (
        <div
          style={{
            padding: '5px 12px',
            fontSize: 11,
            textAlign: 'center',
            background: 'color-mix(in srgb, var(--accent-secondary) 14%, var(--bg-surface))',
            color: 'var(--accent-secondary)',
          }}
        >
          {wakeLock.message}（點擊上方「恆亮待命」可重試）
        </div>
      )}

      {/* Persistent Single / Dual Superset Track Bar (Consistent Height) */}
      <div className="workout-track-bar">
        {isSuperset ? (
          activeWorkout.active_drafts.map((draft, idx) => {
            const ex = EXERCISE_MAP[draft.exercise_id];
            const doneCount = draft.sets.filter((s) => !s.is_warmup && s.completed).length;
            const totalCount = draft.sets.filter((s) => !s.is_warmup).length;
            return (
              <button
                key={draft.exercise_id}
                className={`track-tab ${tabIndex === idx ? 'active' : ''}`}
                onClick={() => {
                  onSwitchTab(idx as 0 | 1);
                  setShowCues(false);
                }}
              >
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {idx === 0 ? 'A' : 'B'} · {ex?.names.zh ?? draft.exercise_id}
                </span>
                <span className="badge" style={{ flexShrink: 0 }}>
                  {doneCount}/{totalCount}
                </span>
              </button>
            );
          })
        ) : (
          <div className="track-tab single-locked">
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {exercise.names.zh}
            </span>
          </div>
        )}
      </div>

      {/* Main Scrollable Workout Body */}
      <div className="workout-scroll">
        {/* Exercise Header, Dynamic Equipment Settings & Quick Tools */}
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
            <div>
              <div style={{ fontWeight: 900, fontSize: 16 }}>{exercise.names.zh}</div>
              <div className="muted" style={{ marginTop: 2 }}>
                {equipment?.name} · {exercise.is_unilateral ? '單邊交替（×2）' : '雙邊同步'}
                {exercise.load_type !== 'external' &&
                  ` · 含自重 ${Math.round(exercise.bodyweight_ratio * 100)}%`}
              </div>
            </div>

            <div style={{ display: 'flex', gap: 6, flexShrink: 0, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
              <button
                className={`btn btn-sm ${showCues ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setShowCues((v) => !v)}
                aria-label="展開動作要點"
              >
                <Info size={14} /> 要點
              </button>
              <button
                className="btn btn-secondary btn-sm"
                onClick={() => setBookExercise(exercise)}
                aria-label="開啟動作庫詳情"
              >
                <BookOpen size={14} /> 動作庫
              </button>
              {equipment?.uses_plates && (
                <button
                  className="btn btn-secondary btn-sm"
                  onClick={openPlateCalculator}
                  aria-label="開啟槓片配重計算器"
                >
                  <Dumbbell size={14} /> 配重
                </button>
              )}
            </div>
          </div>

          {/* Inline Action Summary & Posture Focus Drawer */}
          {showCues && (
            <div
              className="card-elevated"
              style={{
                borderColor: 'color-mix(in srgb, var(--accent-primary) 50%, var(--border-subtle))',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div>
                <div style={{ fontSize: 12, fontWeight: 800, color: theme.accent_primary, marginBottom: 3 }}>
                  動作簡述
                </div>
                <div style={{ fontSize: 13, fontWeight: 700, lineHeight: 1.45 }}>
                  {exercise.mind_muscle_cue}
                </div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div className="muted" style={{ fontWeight: 700 }}>姿勢重點：</div>
                {exercise.quick_cues.map((cue, i) => (
                  <div key={i} style={{ fontSize: 12, lineHeight: 1.45 }}>
                    <strong>{i + 1}.</strong> {cue}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Dynamic Equipment Adjustable Fields */}
          {equipment && equipment.adjustable_fields.length > 0 && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 8 }}>
              {equipment.adjustable_fields.map((field) => (
                <label key={field.key} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span className="muted" style={{ fontSize: 11, fontWeight: 700 }}>
                    {field.label}
                    {field.must_match_for_superset ? ' ⚡' : ''}
                  </span>
                  <select
                    className="select-field"
                    style={{ padding: '7px 8px', fontSize: 12, fontWeight: 700 }}
                    value={currentDraft.equipment_settings[field.key] ?? field.default_value}
                    onChange={(e) => updateEquipmentSetting(field.key, e.target.value)}
                  >
                    {field.options.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          )}
        </section>

        {/* Sets Table */}
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              <div className="section-title">組數與負重紀錄</div>
              <div className="muted">
                有效總訓練量：<strong style={{ color: theme.accent_primary }}>{currentVolumeKg} kg</strong>
              </div>
              <div className="muted" style={{ fontSize: 11 }}>
                {historicalAvg && volumeDeltaKg !== null ? (
                  <>
                    日誌均值 {historicalAvg.avgKg} kg（{historicalAvg.count} 次）· 差異{' '}
                    <strong
                      style={{
                        color:
                          volumeDeltaKg > 0
                            ? '#4ade80'
                            : volumeDeltaKg < 0
                              ? theme.accent_secondary
                              : 'var(--text-primary)',
                      }}
                    >
                      {volumeDeltaKg > 0 ? `+${volumeDeltaKg}` : `${volumeDeltaKg}`} kg
                    </strong>
                  </>
                ) : (
                  '日誌均值：尚無歷史紀錄'
                )}
              </div>
            </div>
            <button
              className="btn btn-secondary btn-sm unit-toggle-btn"
              onClick={toggleUnit}
              aria-label="切換公斤與磅單位"
            >
              {currentDraft.unit.toUpperCase()} ⇄
            </button>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '44px 1fr 116px 42px',
              gap: 8,
              padding: '0 8px',
              fontSize: 11,
              color: 'var(--text-secondary)',
              fontWeight: 700,
            }}
          >
            <span>組別</span>
            <span>
              {exercise.load_type === 'bodyweight'
                ? `外加(${currentDraft.unit})`
                : `重量(${currentDraft.unit})`}
            </span>
            <span style={{ textAlign: 'center' }}>次數</span>
            <span style={{ textAlign: 'center' }}>完成</span>
          </div>

          {currentDraft.sets.map((s, idx) => {
            const formalIndex = currentDraft.sets
              .slice(0, idx + 1)
              .filter((x) => !x.is_warmup).length;

            return (
              <div
                key={s.id}
                className={`set-row ${s.is_warmup ? 'warmup' : ''} ${s.completed ? 'completed' : ''}`}
              >
                <div style={{ textAlign: 'center' }}>
                  {s.is_warmup ? (
                    <span className="badge badge-accent" style={{ fontSize: 10, padding: '2px 5px' }}>
                      熱身
                    </span>
                  ) : (
                    <span style={{ fontWeight: 900, fontSize: 14 }}>#{formalIndex}</span>
                  )}
                </div>

                <div className="weight-stepper">
                  <button
                    className="micro-btn"
                    aria-label="減少 0.5"
                    onClick={() =>
                      updateSet(s.id, { weight: Math.max(0, roundHalf(s.weight - 0.5)) })
                    }
                  >
                    -
                  </button>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    className="weight-input"
                    value={s.weight}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      updateSet(s.id, { weight: Number.isFinite(val) ? Math.max(0, val) : 0 });
                    }}
                  />
                  <button
                    className="micro-btn"
                    aria-label="增加 0.5"
                    onClick={() => updateSet(s.id, { weight: roundHalf(s.weight + 0.5) })}
                  >
                    +
                  </button>
                </div>

                <div className="reps-stepper">
                  <button
                    className="reps-btn"
                    aria-label="減少次數"
                    onClick={() => updateSet(s.id, { reps: Math.max(0, s.reps - 1) })}
                  >
                    <Minus size={16} />
                  </button>
                  <span className="reps-val">{s.reps}</span>
                  <button
                    className="reps-btn"
                    aria-label="增加次數"
                    onClick={() => updateSet(s.id, { reps: s.reps + 1 })}
                  >
                    <Plus size={16} />
                  </button>
                </div>

                <button
                  className={`check-btn ${s.completed ? 'done' : ''}`}
                  aria-label={s.completed ? '取消完成此組' : '標記完成此組'}
                  onClick={() => updateSet(s.id, { completed: !s.completed })}
                >
                  <Check size={18} strokeWidth={3} />
                </button>
              </div>
            );
          })}

          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-secondary btn-sm" style={{ flex: 1 }} onClick={addWorkingSet}>
              <Plus size={14} /> 新增一組
            </button>
            <button
              className="btn btn-secondary btn-sm"
              style={{ flex: 1 }}
              onClick={removeLastWorkingSet}
              disabled={currentDraft.sets.filter((s) => !s.is_warmup).length <= 1}
            >
              <Trash2 size={14} /> 刪除末組
            </button>
          </div>
        </section>

        {/* Binary Effort Rating */}
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="section-title">體感餘力（決定下次漸進建議）</div>
          <div className="effort-grid">
            <button
              className={`effort-btn ${currentDraft.effort === 'just_right' ? 'active' : ''}`}
              onClick={() => updateEffort('just_right')}
            >
              <span>👌 剛好</span>
              <span className="muted" style={{ fontSize: 11, fontWeight: 500 }}>
                下次維持同重
              </span>
            </button>
            <button
              className={`effort-btn ${currentDraft.effort === 'had_reserve' ? 'active' : ''}`}
              onClick={() => updateEffort('had_reserve')}
            >
              <span>💪 有餘力</span>
              <span className="muted" style={{ fontSize: 11, fontWeight: 500 }}>
                下次微升重量
              </span>
            </button>
          </div>

          <button
            className="btn btn-primary btn-full"
            onClick={onSaveDraftAndReturn}
            disabled={!hasAnyCompletedWorking}
            style={{ opacity: hasAnyCompletedWorking ? 1 : 0.55 }}
          >
            <CheckCircle2 size={17} />
            {isSuperset ? '記錄此組超級組並返回機台選單' : '記錄此動作並返回機台選單'}
          </button>
        </section>
      </div>

      {/* Minimalist Persistent Count-Up Rest Stopwatch (Symbol-only action button) */}
      <footer className="rest-timer-bar">
        <div>
          <div className="muted" style={{ fontSize: 11, fontWeight: 700 }}>
            組間計時
          </div>
          <div className="timer-readout" data-testid="rest-timer-readout">
            {restElapsed}
          </div>
        </div>
        <button
          className="btn btn-primary timer-icon-btn"
          onClick={onResetRestTimer}
          aria-label={isTimerRunning ? '歸零重計' : '開始計數'}
          title={isTimerRunning ? '歸零重計' : '開始計數'}
        >
          {isTimerRunning ? (
            <CornerDownLeft size={20} strokeWidth={2.5} />
          ) : (
            <Play size={20} fill="currentColor" strokeWidth={2} />
          )}
        </button>
      </footer>

      {/* Exercise Reference Book Pop-out Modal (Beginner-friendly quick lookup) */}
      {bookExercise && (
        <ExerciseDetailModal
          exercise={bookExercise}
          theme={theme}
          characterId={characterId}
          svgMap={svgMap}
          equipmentMap={equipmentMap}
          prefs={prefs}
          onSelectVariant={(next) => setBookExercise(next)}
          onUpdateExercisePref={onUpdateExercisePref}
          onClose={() => setBookExercise(null)}
        />
      )}

      {/* Plate Calculator Pop-out Dialog */}
      {showPlateCalc && (
        <div className="modal-backdrop center" onClick={() => setShowPlateCalc(false)}>
          <div className="dialog-card" onClick={(e) => e.stopPropagation()}>
            <div className="section-header" style={{ marginBottom: 0 }}>
              <div className="section-title">
                <Dumbbell size={16} color={theme.accent_primary} />
                單邊槓片配重計算器
              </div>
              <button className="icon-btn" onClick={() => setShowPlateCalc(false)}>
                <X size={16} />
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <label>
                <div className="muted" style={{ marginBottom: 4 }}>
                  目標總重（{currentDraft.unit}）
                </div>
                <input
                  type="number"
                  step="0.5"
                  className="input-field"
                  value={plateTargetInput}
                  onChange={(e) => setPlateTargetInput(e.target.value)}
                />
              </label>
              <label>
                <div className="muted" style={{ marginBottom: 4 }}>
                  空槓重（kg）
                </div>
                <input
                  type="number"
                  step="2.5"
                  className="input-field"
                  value={plateBarWeight}
                  onChange={(e) => setPlateBarWeight(parseFloat(e.target.value) || 0)}
                />
              </label>
            </div>

            <div className="card-elevated" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                <span className="muted">單邊需掛重量</span>
                <strong style={{ color: theme.accent_primary }}>
                  {plateBreakdown.perSideTargetKg} kg / 側
                </strong>
              </div>

              {plateBreakdown.platesPerSide.length === 0 ? (
                <div className="muted" style={{ textAlign: 'center', padding: '10px 0' }}>
                  無需加掛槓片（等於或低於空槓重 {plateBarWeight} kg）
                </div>
              ) : (
                <div className="chip-row">
                  {plateBreakdown.platesPerSide.map((p) => (
                    <span
                      key={p.weight}
                      className="badge badge-accent"
                      style={{ fontSize: 13, padding: '6px 10px' }}
                    >
                      {p.weight} kg × {p.count}
                    </span>
                  ))}
                </div>
              )}

              <div className="muted" style={{ fontSize: 11 }}>
                實際可配總重：{plateBreakdown.achievableTotalKg} kg
                {plateBreakdown.remainderKg > 0 && `（差額 ${plateBreakdown.remainderKg} kg）`}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
