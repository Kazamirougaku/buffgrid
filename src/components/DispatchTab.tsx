import { useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  ChevronRight,
  Dumbbell,
  Layers,
  ListChecks,
  Play,
  Target,
  X,
  Zap,
} from 'lucide-react';
import { MUSCLE_UI_GROUPS, getMuscleUiGroup } from '../data/muscleGroups';
import { MUSCLES, MUSCLE_MAP } from '../data/registry';
import { buildTacticalRecommendations } from '../engine/dispatch';
import { getRecoveryColor } from '../engine/recovery';
import type {
  ActiveWorkoutState,
  EquipmentDefinition,
  ExerciseDefinition,
  ExerciseUserPreference,
  GymProfile,
  MuscleRecoveryStatus,
  SingleRecommendation,
  SupersetRecommendation,
  ThemeConfig,
} from '../types/domain';
import { PRIORITY_LABELS } from './ExerciseDetailModal';

const CATEGORY_ORDER = ['自由重量', '固定軌跡', '滑輪'];

interface DispatchTabProps {
  theme: ThemeConfig;
  gyms: GymProfile[];
  activeGym: GymProfile;
  equipmentList: EquipmentDefinition[];
  equipmentMap: Record<string, EquipmentDefinition>;
  onChangeGym: (gymId: string) => void;
  recoveryMap: Record<string, MuscleRecoveryStatus>;
  prefs: Record<string, ExerciseUserPreference>;
  activeWorkout: ActiveWorkoutState | null;
  onStartSingleExercise: (exercise: ExerciseDefinition) => void;
  onStartSuperset: (superset: SupersetRecommendation) => void;
  onResumeActiveDraft: () => void;
  onFinishWorkoutSession: () => void;
}

export function DispatchTab({
  theme,
  gyms,
  activeGym,
  equipmentList,
  equipmentMap,
  onChangeGym,
  recoveryMap,
  prefs,
  activeWorkout,
  onStartSingleExercise,
  onStartSuperset,
  onResumeActiveDraft,
  onFinishWorkoutSession,
}: DispatchTabProps) {
  // Active Task Pool toggle ('large' <-> 'aux_core')
  const [poolMode, setPoolMode] = useState<'large' | 'aux_core'>('large');
  // Exclusive single-select equipment filter: null = 全部
  const [selectedEquipmentId, setSelectedEquipmentId] = useState<string | null>(null);
  // Pop-out task pool checklist modal
  const [poolModalTab, setPoolModalTab] = useState<'large' | 'aux_core' | null>(null);

  const trainedExercisesInSession = useMemo(() => {
    const set = new Set<string>();
    if (!activeWorkout) return set;
    for (const entry of activeWorkout.completed_entries) {
      if (entry.total_volume_kg > 0) set.add(entry.exercise_id);
    }
    return set;
  }, [activeWorkout]);

  const dispatch = useMemo(
    () =>
      buildTacticalRecommendations({
        gym: activeGym,
        recoveryMap,
        prefs,
        selectedEquipmentIds: selectedEquipmentId ? [selectedEquipmentId] : [],
        temporarilyOccupiedIds: [],
        armFinisherManualUnlock: poolMode === 'aux_core',
        poolMode,
        alreadyHitMuscleIds: new Set(),
        equipmentMap,
      }),
    [activeGym, recoveryMap, prefs, selectedEquipmentId, poolMode, equipmentMap]
  );

  // Group available gym equipment into 自由重量 / 固定軌跡 / 滑輪 (+ any custom folder categories)
  const groupedEquipment = useMemo(() => {
    const available = equipmentList.filter((eq) => {
      if (eq.id === 'stretch_props') return false;
      const stock = activeGym.equipment_stock[eq.id];
      // Newly added equipment files in /data/equipment/ default to available in full commercial gym
      if (stock === undefined) return activeGym.id === 'commercial_full';
      return stock > 0;
    });

    const catNames = Array.from(
      new Set([
        ...CATEGORY_ORDER,
        ...available.map((e) => e.category),
      ])
    );

    return catNames
      .map((cat) => ({
        category: cat,
        items: available.filter((e) => e.category === cat),
      }))
      .filter((g) => g.items.length > 0);
  }, [equipmentList, activeGym]);

  const totalLargeCount = useMemo(() => MUSCLES.filter((m) => m.tier === 'large').length, []);
  const totalAuxCoreCount = useMemo(() => MUSCLES.filter((m) => m.tier !== 'large').length, []);

  const poolModalGroups = useMemo(() => {
    if (!poolModalTab) return [];
    const targetList =
      poolModalTab === 'large'
        ? dispatch.task_pool.large_ready
        : dispatch.task_pool.aux_core_ready;

    return MUSCLE_UI_GROUPS.map((grp) => ({
      ...grp,
      items: targetList.filter((s) => getMuscleUiGroup(s.muscle) === grp.id),
    })).filter((g) => g.items.length > 0);
  }, [poolModalTab, dispatch.task_pool]);

  const renderMuscleRecoveryTags = (ex: ExerciseDefinition) => {
    const sorted = [...ex.muscles].sort((a, b) => b.weight - a.weight);
    const primary = sorted[0];
    const synergists = sorted.slice(1, 4);

    const primarySt = primary ? recoveryMap[primary.muscle_id] : undefined;
    const primaryColor = primarySt
      ? getRecoveryColor(primarySt.recovery_pct, theme.muscle_gradient)
      : theme.accent_primary;

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 6 }}>
        {primary && primarySt && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', fontSize: 12 }}>
            <span className="muted" style={{ fontSize: 11, fontWeight: 700 }}>主肌群</span>
            <span
              className="badge"
              style={{
                borderColor: primaryColor,
                color: primaryColor,
                background: 'var(--bg-elevated)',
              }}
            >
              <span className="status-dot" style={{ width: 7, height: 7, background: primaryColor }} />
              {primarySt.muscle.short_name} {primarySt.recovery_pct}%
            </span>
          </div>
        )}
        {synergists.length > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap', fontSize: 11 }}>
            <span className="muted" style={{ fontSize: 11, fontWeight: 700 }}>輔助</span>
            {synergists.map((syn) => {
              const st = recoveryMap[syn.muscle_id];
              if (!st) return null;
              const col = getRecoveryColor(st.recovery_pct, theme.muscle_gradient);
              return (
                <span key={syn.muscle_id} className="badge" style={{ fontSize: 11 }}>
                  <span className="status-dot" style={{ width: 6, height: 6, background: col }} />
                  {st.muscle.short_name} {st.recovery_pct}%
                </span>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const renderExerciseBar = (rec: SingleRecommendation) => {
    const eq = equipmentMap[rec.exercise.equipment_id];
    const doneInSession = trainedExercisesInSession.has(rec.exercise.id);
    return (
      <button
        key={rec.exercise.id}
        type="button"
        className="card clickable-card"
        onClick={() => onStartSingleExercise(rec.exercise)}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          opacity: rec.priority === 'low' ? 0.62 : 1,
        }}
      >
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <span style={{ fontWeight: 800, fontSize: 14 }}>{rec.exercise.names.zh}</span>
            <span className="badge">{eq?.short_name ?? rec.exercise.equipment_id}</span>
            {rec.priority !== 'medium' && (
              <span className={`badge priority-${rec.priority}`}>
                {PRIORITY_LABELS[rec.priority]}
              </span>
            )}
            {doneInSession && <span className="badge badge-accent">本次已練</span>}
          </div>
          {renderMuscleRecoveryTags(rec.exercise)}
        </div>
        <ChevronRight size={18} color="var(--text-secondary)" style={{ flexShrink: 0 }} />
      </button>
    );
  };

  return (
    <>
      {/* Gym Switcher (placed above Active Session Banner) */}
      <section className="card" style={{ padding: '10px 12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Building2 size={18} color={theme.accent_primary} />
          <div style={{ flex: 1 }}>
            <div className="muted" style={{ fontSize: 11 }}>場地（跨場地共用歷史配重）</div>
            <select
              aria-label="選擇健身房場地"
              className="select-field"
              style={{ marginTop: 4, padding: '7px 10px', fontWeight: 700 }}
              value={activeGym.id}
              onChange={(e) => {
                onChangeGym(e.target.value);
                setSelectedEquipmentId(null);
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

      {/* Active Session Banner */}
      {activeWorkout && (
        <section className="card card-accent" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontWeight: 900, fontSize: 14, color: theme.accent_primary }}>
            訓練進行中（已完成 {activeWorkout.completed_entries.length} 項動作）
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
              <CheckCircle2 size={14} /> 結束並結算
            </button>
          </div>
        </section>
      )}

      {/* Muscle Task Pool: Full-area Left/Right Toggle Tab + "檢視清單" Pop-out Button */}
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="section-header" style={{ marginBottom: 0 }}>
          <div className="section-title">
            <ListChecks size={15} color={theme.accent_primary} />
            肌群任務池（≥85% 恢復）
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setPoolModalTab(poolMode)}
          >
            檢視清單
          </button>
        </div>

        <button
          type="button"
          className="pool-toggle-bar"
          aria-label="切換大肌群與輔助核心任務池"
          onClick={() => setPoolMode((prev) => (prev === 'large' ? 'aux_core' : 'large'))}
        >
          <span className={`pool-toggle-option ${poolMode === 'large' ? 'active' : ''}`}>
            大肌群 ({dispatch.task_pool.large_ready.length}/{totalLargeCount})
          </span>
          <span className={`pool-toggle-option ${poolMode === 'aux_core' ? 'active' : ''}`}>
            輔助與核心 ({dispatch.task_pool.aux_core_ready.length}/{totalAuxCoreCount})
          </span>
        </button>
      </section>

      {/* Target Open Equipment Exclusive Filter (Categorized into 自由重量 / 固定軌跡 / 滑輪) */}
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="section-header" style={{ marginBottom: 0 }}>
          <div className="section-title">
            <Dumbbell size={15} color={theme.accent_primary} />
            目標空機台
          </div>
          <button
            type="button"
            className={`chip ${selectedEquipmentId === null ? 'active' : ''}`}
            onClick={() => setSelectedEquipmentId(null)}
          >
            全部
          </button>
        </div>

        <div className="eq-group-list">
          {groupedEquipment.map((group) => (
            <div key={group.category} className="eq-group-row">
              <div className="eq-group-label">{group.category}</div>
              <div className="chip-row">
                {group.items.map((eq) => {
                  const isSelected = selectedEquipmentId === eq.id;
                  return (
                    <button
                      key={eq.id}
                      type="button"
                      className={`chip ${isSelected ? 'active' : ''}`}
                      onClick={() =>
                        setSelectedEquipmentId((prev) => (prev === eq.id ? null : eq.id))
                      }
                    >
                      {eq.short_name}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 1. Supersets */}
      {dispatch.supersets.length > 0 && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div className="section-header" style={{ marginBottom: 0 }}>
            <div className="section-title">
              <Zap size={15} color={theme.accent_primary} />
              超級組（{dispatch.supersets.length}）
            </div>
            <span className="muted">同台免調設定</span>
          </div>

          {dispatch.supersets.slice(0, 4).map((ss) => {
            const primA = ss.exercise_a.muscles[0]?.muscle_id;
            const primB = ss.exercise_b.muscles[0]?.muscle_id;
            const stA = primA ? recoveryMap[primA] : undefined;
            const stB = primB ? recoveryMap[primB] : undefined;
            return (
              <button
                key={ss.id}
                type="button"
                className="card card-accent clickable-card"
                onClick={() => onStartSuperset(ss)}
                style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                  <span className="badge badge-accent">
                    ⚡ {ss.equipment.short_name} · {ss.reason}
                  </span>
                  <ChevronRight size={16} color={theme.accent_primary} />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, width: '100%' }}>
                  <div className="card-elevated" style={{ padding: 9 }}>
                    <div className="muted" style={{ fontSize: 10, fontWeight: 700 }}>動作 A</div>
                    <div style={{ fontWeight: 800, fontSize: 13, marginTop: 2 }}>{ss.exercise_a.names.zh}</div>
                    {stA && (
                      <div style={{ fontSize: 11, marginTop: 4, color: getRecoveryColor(stA.recovery_pct, theme.muscle_gradient), fontWeight: 700 }}>
                        主：{stA.muscle.short_name} {stA.recovery_pct}%
                      </div>
                    )}
                  </div>
                  <div className="card-elevated" style={{ padding: 9 }}>
                    <div className="muted" style={{ fontSize: 10, fontWeight: 700 }}>動作 B</div>
                    <div style={{ fontWeight: 800, fontSize: 13, marginTop: 2 }}>{ss.exercise_b.names.zh}</div>
                    {stB && (
                      <div style={{ fontSize: 11, marginTop: 4, color: getRecoveryColor(stB.recovery_pct, theme.muscle_gradient), fontWeight: 700 }}>
                        主：{stB.muscle.short_name} {stB.recovery_pct}%
                      </div>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </section>
      )}

      {/* 2. Compound Exercises */}
      {dispatch.compounds.length > 0 && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div className="section-header" style={{ marginBottom: 0 }}>
            <div className="section-title">
              <Layers size={15} color={theme.accent_primary} />
              複合動作（{dispatch.compounds.length}）
            </div>
          </div>
          {dispatch.compounds.slice(0, 16).map(renderExerciseBar)}
        </section>
      )}

      {/* 3. Isolation Exercises */}
      {dispatch.isolations.length > 0 && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div className="section-header" style={{ marginBottom: 0 }}>
            <div className="section-title">
              <Target size={15} color={theme.accent_primary} />
              孤立動作（{dispatch.isolations.length}）
            </div>
          </div>
          {dispatch.isolations.slice(0, 16).map(renderExerciseBar)}
        </section>
      )}

      {dispatch.compounds.length === 0 && dispatch.isolations.length === 0 && (
        <div className="card" style={{ textAlign: 'center', padding: 24 }}>
          <div style={{ fontWeight: 800, marginBottom: 4 }}>此機台於目前任務池無對應動作</div>
          <div className="muted">
            可切換上方任務池（大肌群 ⇄ 輔助與核心）或改選其他目標空機台
          </div>
        </div>
      )}

      {/* Pop-Out Modal: Categorized Task Pool List (opened via 檢視清單) */}
      {poolModalTab && (
        <div className="modal-backdrop center" onClick={() => setPoolModalTab(null)}>
          <div className="dialog-card" onClick={(e) => e.stopPropagation()}>
            <div className="section-header" style={{ marginBottom: 0, alignItems: 'center' }}>
              <div className="section-title">
                <ListChecks size={16} color={theme.accent_primary} />
                {poolModalTab === 'large' ? '大肌群任務池' : '輔助與核心肌群任務池'}
              </div>
              <button className="icon-btn-compact" aria-label="關閉任務池" onClick={() => setPoolModalTab(null)}>
                <X size={14} />
              </button>
            </div>

            <div className="segmented">
              <button
                className={`segmented-btn ${poolModalTab === 'large' ? 'active' : ''}`}
                onClick={() => setPoolModalTab('large')}
              >
                大肌群 ({dispatch.task_pool.large_ready.length}/{totalLargeCount})
              </button>
              <button
                className={`segmented-btn ${poolModalTab === 'aux_core' ? 'active' : ''}`}
                onClick={() => setPoolModalTab('aux_core')}
              >
                輔助與核心 ({dispatch.task_pool.aux_core_ready.length}/{totalAuxCoreCount})
              </button>
            </div>

            {poolModalGroups.length === 0 ? (
              <div className="muted" style={{ textAlign: 'center', padding: '18px 0' }}>
                目前無 ≥85% 就緒肌群。
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {poolModalGroups.map((grp) => (
                  <div key={grp.id} className="card-elevated" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ fontSize: 12, fontWeight: 800, color: theme.accent_primary }}>
                      {grp.label}（{grp.items.length}）
                    </div>
                    <div className="chip-row">
                      {grp.items.map((st) => {
                        const col = getRecoveryColor(st.recovery_pct, theme.muscle_gradient);
                        return (
                          <span
                            key={st.muscle.id}
                            className={`badge ${st.is_idle_overdue ? 'badge-accent' : ''}`}
                            style={{ padding: '4px 9px', fontSize: 12 }}
                          >
                            <span className="status-dot" style={{ width: 7, height: 7, background: col }} />
                            {MUSCLE_MAP[st.muscle.id]?.short_name ?? st.muscle.name_zh} {st.recovery_pct}%
                            {st.is_idle_overdue ? ' · 超時' : ''}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
