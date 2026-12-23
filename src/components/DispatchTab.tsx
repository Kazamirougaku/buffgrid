import { useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Dumbbell,
  Flame,
  Lock,
  Play,
  SlidersHorizontal,
  Unlock,
  Zap,
} from 'lucide-react';
import { EQUIPMENT_LIST, EQUIPMENT_MAP, MUSCLE_MAP } from '../data/registry';
import { buildTacticalRecommendations } from '../engine/dispatch';
import type {
  ActiveWorkoutState,
  ExerciseDefinition,
  ExerciseUserPreference,
  GymProfile,
  MuscleRecoveryStatus,
  SupersetRecommendation,
  ThemeConfig,
} from '../types/domain';

interface DispatchTabProps {
  theme: ThemeConfig;
  gyms: GymProfile[];
  activeGym: GymProfile;
  onChangeGym: (gymId: string) => void;
  recoveryMap: Record<string, MuscleRecoveryStatus>;
  prefs: Record<string, ExerciseUserPreference>;
  activeWorkout: ActiveWorkoutState | null;
  armFinisherManualUnlock: boolean;
  onToggleArmFinisherUnlock: () => void;
  temporarilyOccupied: string[];
  onToggleOccupiedEquipment: (equipmentId: string) => void;
  onStartSingleExercise: (exercise: ExerciseDefinition) => void;
  onStartSuperset: (superset: SupersetRecommendation) => void;
  onResumeActiveDraft: () => void;
  onFinishWorkoutSession: () => void;
}

export function DispatchTab({
  theme,
  gyms,
  activeGym,
  onChangeGym,
  recoveryMap,
  prefs,
  activeWorkout,
  armFinisherManualUnlock,
  onToggleArmFinisherUnlock,
  temporarilyOccupied,
  onToggleOccupiedEquipment,
  onStartSingleExercise,
  onStartSuperset,
  onResumeActiveDraft,
  onFinishWorkoutSession,
}: DispatchTabProps) {
  const [selectedEquipmentIds, setSelectedEquipmentIds] = useState<string[]>([]);
  const [occupiedEditMode, setOccupiedEditMode] = useState(false);

  const alreadyHitMuscleIds = useMemo(() => {
    const hit = new Set<string>();
    if (!activeWorkout) return hit;
    for (const entry of activeWorkout.completed_entries) {
      if (entry.total_volume_kg <= 0) continue;
      // Primary muscles trained in current session are marked done for today's pool
      // (imported dynamically via recovery or exercise map)
      const firstId = entry.exercise_id;
      if (firstId) hit.add(firstId);
    }
    return hit;
  }, [activeWorkout]);

  // Extract actual muscle IDs already trained in this live session
  const trainedMusclesToday = useMemo(() => {
    const set = new Set<string>();
    if (!activeWorkout) return set;
    for (const entry of activeWorkout.completed_entries) {
      if (entry.total_volume_kg <= 0) continue;
      // Look up from all recommendations or exercise list handled by dispatch if needed
      set.add(entry.exercise_id);
    }
    return set;
  }, [activeWorkout]);

  const dispatch = useMemo(
    () =>
      buildTacticalRecommendations({
        gym: activeGym,
        recoveryMap,
        prefs,
        selectedEquipmentIds,
        temporarilyOccupiedIds: temporarilyOccupied,
        armFinisherManualUnlock,
        alreadyHitMuscleIds: new Set(),
      }),
    [
      activeGym,
      recoveryMap,
      prefs,
      selectedEquipmentIds,
      temporarilyOccupied,
      armFinisherManualUnlock,
    ]
  );

  const availableEquipmentInGym = useMemo(
    () => EQUIPMENT_LIST.filter((eq) => (activeGym.equipment_stock[eq.id] ?? 0) > 0),
    [activeGym]
  );

  const toggleEquipmentFilter = (eqId: string) => {
    if (occupiedEditMode) {
      onToggleOccupiedEquipment(eqId);
      setSelectedEquipmentIds((prev) => prev.filter((id) => id !== eqId));
      return;
    }
    setSelectedEquipmentIds((prev) =>
      prev.includes(eqId) ? prev.filter((id) => id !== eqId) : [...prev, eqId]
    );
  };

  void alreadyHitMuscleIds;

  return (
    <>
      {/* Active Session Banner if user already logged sets in this workout */}
      {activeWorkout && (
        <section className="card card-accent" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ fontWeight: 900, fontSize: 14, color: theme.accent_primary }}>
                🔥 本次訓練進行中（已完成 {activeWorkout.completed_entries.length} 項動作）
              </div>
              <div className="muted">可直接點選下方空台繼續下一組，或按結束結算肌群消耗</div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {activeWorkout.active_drafts.length > 0 && (
              <button className="btn btn-primary btn-sm" style={{ flex: 1 }} onClick={onResumeActiveDraft}>
                <Play size={14} /> 回到執行畫面
              </button>
            )}
            <button
              className="btn btn-danger btn-sm"
              style={{ flex: 1 }}
              onClick={onFinishWorkoutSession}
            >
              <CheckCircle2 size={14} /> 結束並結算本次訓練
            </button>
          </div>
        </section>
      )}

      {/* Gym Switcher */}
      <section className="card" style={{ padding: '10px 12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Building2 size={18} color={theme.accent_primary} />
          <div style={{ flex: 1 }}>
            <div className="muted" style={{ fontSize: 11 }}>目前所在健身房（跨場地共用歷史配重）</div>
            <select
              aria-label="選擇健身房場地"
              className="select-field"
              style={{ marginTop: 4, padding: '7px 10px', fontWeight: 700 }}
              value={activeGym.id}
              onChange={(e) => {
                onChangeGym(e.target.value);
                setSelectedEquipmentIds([]);
              }}
            >
              {gyms.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* Today's Muscle Task Pool + Arm Finisher Lock */}
      <section className="card">
        <div className="section-header">
          <div className="section-title">
            <Flame size={15} color={theme.accent_primary} />
            今日肌群任務池（≥85% 恢復）
          </div>
          <span className="badge badge-accent">{dispatch.task_pool.main_ready.length} 主肌群待命</span>
        </div>

        <div className="chip-row" style={{ marginBottom: 12 }}>
          {dispatch.task_pool.main_ready.slice(0, 10).map((s) => (
            <span
              key={s.muscle.id}
              className={`chip ${s.is_idle_overdue ? 'overdue' : 'active'}`}
              style={{ cursor: 'default' }}
            >
              {s.muscle.short_name} {s.recovery_pct}%
              {s.is_idle_overdue ? ' 🔥' : ''}
            </span>
          ))}
          {dispatch.task_pool.main_ready.length > 10 && (
            <span className="chip" style={{ cursor: 'default' }}>
              +{dispatch.task_pool.main_ready.length - 10} 條
            </span>
          )}
        </div>

        {/* Arm Finisher Lock Strip */}
        <div
          className="card-elevated"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            padding: '10px 12px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {dispatch.task_pool.arm_finisher_active ? (
              <Unlock size={16} color={theme.accent_primary} />
            ) : (
              <Lock size={16} color={theme.accent_secondary} />
            )}
            <div>
              <div style={{ fontSize: 12, fontWeight: 800 }}>
                手臂孤立收尾區（{dispatch.task_pool.arm_finisher_ready.length} 條滿血）
              </div>
              <div className="muted" style={{ fontSize: 11 }}>
                {dispatch.task_pool.arm_finisher_auto_unlocked
                  ? '上肢大肌群無待練項目，已自動解鎖手臂收尾！'
                  : dispatch.task_pool.arm_finisher_active
                    ? '已手動解鎖：推薦清單納入二三頭與前臂孤立動作'
                    : `防呆鎖定中（尚有 ${dispatch.task_pool.remaining_synergist_muscles.length} 條上肢協同肌群未練）`}
              </div>
            </div>
          </div>

          {!dispatch.task_pool.arm_finisher_auto_unlocked && (
            <button
              className={`btn btn-sm ${
                dispatch.task_pool.arm_finisher_active ? 'btn-secondary' : 'btn-primary'
              }`}
              onClick={onToggleArmFinisherUnlock}
            >
              {dispatch.task_pool.arm_finisher_active ? '重新鎖定' : '進入今日收尾'}
            </button>
          )}
        </div>
      </section>

      {/* Empty-Machine Reverse Filter Bar */}
      <section className="card">
        <div className="section-header" style={{ marginBottom: 8 }}>
          <div className="section-title">
            <Dumbbell size={15} color={theme.accent_primary} />
            現場空台反推快篩
          </div>
          <button
            className={`btn btn-sm ${occupiedEditMode ? 'btn-danger' : 'btn-secondary'}`}
            onClick={() => setOccupiedEditMode((v) => !v)}
          >
            <SlidersHorizontal size={13} />
            {occupiedEditMode ? '完成佔用標記' : '標記被佔用'}
          </button>
        </div>

        <div className="muted" style={{ marginBottom: 8 }}>
          {occupiedEditMode
            ? '點擊現場「正被佔用」的稀缺器材將其暫時排除於本次推薦'
            : '點擊現場有空的器材標籤，立即篩選免排隊最佳動作'}
        </div>

        <div className="chip-scroll">
          {!occupiedEditMode && (
            <button
              className={`chip ${selectedEquipmentIds.length === 0 ? 'active' : ''}`}
              onClick={() => setSelectedEquipmentIds([])}
            >
              全部空台 ({availableEquipmentInGym.length - temporarilyOccupied.length})
            </button>
          )}
          {availableEquipmentInGym.map((eq) => {
            const isOccupied = temporarilyOccupied.includes(eq.id);
            const isSelected = selectedEquipmentIds.includes(eq.id);
            const stock = activeGym.equipment_stock[eq.id] ?? 0;
            return (
              <button
                key={eq.id}
                className={`chip ${isOccupied ? 'occupied' : isSelected ? 'active' : ''}`}
                onClick={() => toggleEquipmentFilter(eq.id)}
              >
                {eq.short_name}
                {stock === 1 && !isOccupied ? ' (稀)' : ''}
                {isOccupied ? ' (佔用)' : ''}
              </button>
            );
          })}
        </div>
      </section>

      {/* Priority 1: Zero-Adjust In-Place Supersets */}
      {dispatch.supersets.length > 0 && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="section-header" style={{ marginBottom: 0 }}>
            <div className="section-title">
              <Zap size={16} color={theme.accent_primary} />
              免調設定原地超級組推薦
            </div>
            <span className="muted">同台零改插銷・省時翻倍</span>
          </div>

          {dispatch.supersets.slice(0, 4).map((ss) => (
            <div key={ss.id} className="card card-accent" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <span className="badge badge-accent">⚡ {ss.equipment.short_name} · {ss.reason}</span>
                <span className="muted" style={{ fontSize: 11 }}>雙軌紀錄</span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div className="card-elevated" style={{ padding: 9 }}>
                  <div className="muted" style={{ fontSize: 10, fontWeight: 700 }}>動作 A</div>
                  <div style={{ fontWeight: 800, fontSize: 13, marginTop: 2 }}>{ss.exercise_a.names.zh}</div>
                </div>
                <div className="card-elevated" style={{ padding: 9 }}>
                  <div className="muted" style={{ fontSize: 10, fontWeight: 700 }}>動作 B</div>
                  <div style={{ fontWeight: 800, fontSize: 13, marginTop: 2 }}>{ss.exercise_b.names.zh}</div>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <div className="chip-row">
                  {ss.covered_muscles.slice(0, 4).map((mId) => (
                    <span key={mId} className="badge">
                      {MUSCLE_MAP[mId]?.short_name ?? mId}
                    </span>
                  ))}
                </div>
                <button className="btn btn-primary btn-sm" onClick={() => onStartSuperset(ss)}>
                  開練超級組
                </button>
              </div>
            </div>
          ))}
        </section>
      )}

      {/* Priority 2: Ranked Single Exercises */}
      <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div className="section-header" style={{ marginBottom: 0 }}>
          <div className="section-title">🎯 最佳單一動作推薦（{dispatch.singles.length}）</div>
          <span className="muted">依恢復度與閒置加權排序</span>
        </div>

        {dispatch.singles.length === 0 ? (
          <div className="card" style={{ textAlign: 'center', padding: 24 }}>
            <div style={{ fontWeight: 800, marginBottom: 4 }}>目前條件無對應推薦動作</div>
            <div className="muted">
              請取消部分佔用器材標記，或點選上方「進入今日收尾」解鎖手臂肌群
            </div>
          </div>
        ) : (
          dispatch.singles.slice(0, 24).map((rec) => {
            const eq = EQUIPMENT_MAP[rec.exercise.equipment_id];
            const doneToday = trainedMusclesToday.has(rec.exercise.id);
            return (
              <div
                key={rec.exercise.id}
                className="card"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  opacity: rec.deprioritized ? 0.62 : 1,
                }}
              >
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <span style={{ fontWeight: 800, fontSize: 14 }}>{rec.exercise.names.zh}</span>
                    {doneToday && <span className="badge badge-accent">今日已練</span>}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 5, flexWrap: 'wrap' }}>
                    <span className="badge">{eq?.short_name ?? rec.exercise.equipment_id}</span>
                    {rec.reason_tags.map((tag) => (
                      <span
                        key={tag}
                        className={`badge ${tag === '已降權' ? 'badge-warn' : 'badge-accent'}`}
                      >
                        {tag}
                      </span>
                    ))}
                    {rec.covered_muscles.slice(0, 2).map((mId) => (
                      <span key={mId} className="muted" style={{ fontSize: 11 }}>
                        · {MUSCLE_MAP[mId]?.short_name}
                      </span>
                    ))}
                  </div>
                </div>
                <button
                  className="btn btn-primary btn-sm"
                  onClick={() => onStartSingleExercise(rec.exercise)}
                >
                  <Play size={13} /> 開練
                </button>
              </div>
            );
          })
        )}
      </section>
    </>
  );
}
