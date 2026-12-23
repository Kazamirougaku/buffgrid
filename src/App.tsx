import { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, BookOpen, Dumbbell, History, Settings } from 'lucide-react';
import {
  DEFAULT_GYMS,
  EXERCISE_MAP,
  THEMES,
  THEME_MAP,
  createSampleSessions,
} from './data/registry';
import { buildPrefilledDraft } from './engine/dispatch';
import { computeAllMuscleRecovery, computeSessionMuscleImpact } from './engine/recovery';
import { computeEntryVolumeKg } from './engine/units';
import {
  createInitialAppState,
  loadAppState,
  parseBackupJson,
  saveAppState,
  serializeBackupJson,
} from './storage/db';
import type {
  ActiveExerciseDraft,
  AppDataState,
  ExerciseDefinition,
  ExerciseLogEntry,
  ExerciseUserPreference,
  GymProfile,
  SupersetRecommendation,
  UserSettings,
  WorkoutSession,
} from './types/domain';
import { ActiveWorkoutScreen } from './components/ActiveWorkoutScreen';
import { DispatchTab } from './components/DispatchTab';
import { ExercisesTab } from './components/ExercisesTab';
import { HistoryTab } from './components/HistoryTab';
import { SettingsModal } from './components/SettingsModal';
import { StatusTab } from './components/StatusTab';

type MainTab = 'status' | 'dispatch' | 'exercises' | 'history';

export function App() {
  const [state, setState] = useState<AppDataState>(() => createInitialAppState());
  const [hydrated, setHydrated] = useState(false);
  const [activeTab, setActiveTab] = useState<MainTab>('status');
  const [showSettings, setShowSettings] = useState(false);
  const [inExecutionScreen, setInExecutionScreen] = useState(false);
  const [exerciseMuscleFilter, setExerciseMuscleFilter] = useState<string | null>(null);
  const [armFinisherManualUnlock, setArmFinisherManualUnlock] = useState(false);
  const [temporarilyOccupied, setTemporarilyOccupied] = useState<string[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [clockTick, setClockTick] = useState(() => Date.now());

  const notify = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(id);
  }, [toast]);

  // Load persisted offline state on startup
  useEffect(() => {
    let mounted = true;
    loadAppState().then((loaded) => {
      if (!mounted) return;
      setState(loaded);
      if (loaded.active_workout) {
        setArmFinisherManualUnlock(loaded.active_workout.arm_finisher_unlocked);
        setTemporarilyOccupied(loaded.active_workout.temporarily_occupied_equipment);
      }
      setHydrated(true);
    });
    return () => {
      mounted = false;
    };
  }, []);

  // Persist state to IndexedDB + LocalStorage on every change after hydration
  useEffect(() => {
    if (!hydrated) return;
    saveAppState(state).catch(() => {});
  }, [state, hydrated]);

  // Refresh recovery percentages every minute
  useEffect(() => {
    const id = window.setInterval(() => setClockTick(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const theme = THEME_MAP[state.settings.theme_id] ?? THEMES[0];

  // Apply active racing theme CSS variables & meta theme-color
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--bg-primary', theme.bg_primary);
    root.style.setProperty('--bg-surface', theme.bg_surface);
    root.style.setProperty('--bg-elevated', theme.bg_elevated);
    root.style.setProperty('--text-primary', theme.text_primary);
    root.style.setProperty('--text-secondary', theme.text_secondary);
    root.style.setProperty('--border-subtle', theme.border_subtle);
    root.style.setProperty('--accent-primary', theme.accent_primary);
    root.style.setProperty('--accent-secondary', theme.accent_secondary);
    root.style.setProperty('--idle-glow', theme.muscle_gradient.idle_glow);

    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme.bg_primary);
  }, [theme]);

  const activeGym: GymProfile = useMemo(
    () => state.gyms.find((g) => g.id === state.settings.active_gym_id) ?? state.gyms[0] ?? DEFAULT_GYMS[0],
    [state.gyms, state.settings.active_gym_id]
  );

  // Include live completed entries of the current session when previewing recovery
  const sessionsWithLivePreview = useMemo(() => {
    const aw = state.active_workout;
    if (!aw || aw.completed_entries.length === 0) return state.sessions;
    const impact = computeSessionMuscleImpact(aw.completed_entries, state.sessions, clockTick);
    const liveSession: WorkoutSession = {
      id: aw.session_id,
      gym_id: aw.gym_id,
      gym_name: activeGym.name,
      started_at: aw.started_at,
      ended_at: clockTick,
      total_volume_kg: aw.completed_entries.reduce((a, e) => a + e.total_volume_kg, 0),
      entries: aw.completed_entries,
      muscle_volumes_kg: impact.muscle_volumes_kg,
      muscle_drain_pct: impact.muscle_drain_pct,
    };
    return [...state.sessions, liveSession];
  }, [state.sessions, state.active_workout, activeGym.name, clockTick]);

  const recoveryMap = useMemo(
    () => computeAllMuscleRecovery(sessionsWithLivePreview, clockTick),
    [sessionsWithLivePreview, clockTick]
  );

  const updateSettings = (patch: Partial<UserSettings>) => {
    setState((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...patch },
    }));
  };

  const updateExercisePref = (exerciseId: string, patch: Partial<ExerciseUserPreference>) => {
    setState((prev) => {
      const existing = prev.exercise_prefs[exerciseId] ?? {
        exercise_id: exerciseId,
        unit: 'kg' as const,
        custom_settings: {},
        deprioritized: false,
      };
      return {
        ...prev,
        exercise_prefs: {
          ...prev.exercise_prefs,
          [exerciseId]: { ...existing, ...patch },
        },
      };
    });
  };

  const launchDrafts = (drafts: ActiveExerciseDraft[]) => {
    const nowTs = Date.now();
    setState((prev) => ({
      ...prev,
      active_workout: prev.active_workout
        ? {
            ...prev.active_workout,
            active_drafts: drafts,
            active_tab_index: 0,
            arm_finisher_unlocked: armFinisherManualUnlock,
            temporarily_occupied_equipment: temporarilyOccupied,
          }
        : {
            session_id: `session_${nowTs}`,
            gym_id: activeGym.id,
            started_at: nowTs,
            completed_entries: [],
            active_drafts: drafts,
            active_tab_index: 0,
            rest_timer_started_at: null,
            temporarily_occupied_equipment: temporarilyOccupied,
            arm_finisher_unlocked: armFinisherManualUnlock,
          },
    }));
    setInExecutionScreen(true);
  };

  const handleStartSingle = (exercise: ExerciseDefinition) => {
    const draft = buildPrefilledDraft(exercise.id, state.sessions, state.exercise_prefs);
    launchDrafts([draft]);
  };

  const handleStartSuperset = (ss: SupersetRecommendation) => {
    const draftA = buildPrefilledDraft(ss.exercise_a.id, state.sessions, state.exercise_prefs);
    const draftB = buildPrefilledDraft(ss.exercise_b.id, state.sessions, state.exercise_prefs);
    launchDrafts([draftA, draftB]);
  };

  const handleUpdateDraft = (index: 0 | 1, nextDraft: ActiveExerciseDraft) => {
    setState((prev) => {
      if (!prev.active_workout) return prev;
      const nextDrafts = prev.active_workout.active_drafts.map((d, i) =>
        i === index ? nextDraft : d
      );
      return {
        ...prev,
        active_workout: {
          ...prev.active_workout,
          active_drafts: nextDrafts,
        },
      };
    });
  };

  const convertDraftsToEntries = (drafts: ActiveExerciseDraft[], nowTs: number): ExerciseLogEntry[] => {
    const supersetGroupId = drafts.length === 2 ? `ssgrp_${nowTs}` : undefined;
    const entries: ExerciseLogEntry[] = [];
    for (const draft of drafts) {
      const ex = EXERCISE_MAP[draft.exercise_id];
      if (!ex) continue;
      const hasCompletedWorking = draft.sets.some((s) => !s.is_warmup && s.completed);
      if (!hasCompletedWorking) continue;
      const volKg = computeEntryVolumeKg(
        draft.sets,
        draft.unit,
        ex,
        state.settings.bodyweight_kg
      );
      entries.push({
        id: `entry_${nowTs}_${draft.exercise_id}`,
        exercise_id: draft.exercise_id,
        unit: draft.unit,
        equipment_settings: { ...draft.equipment_settings },
        sets: draft.sets,
        effort: draft.effort,
        total_volume_kg: volKg,
        superset_group_id: supersetGroupId,
        completed_at: nowTs,
      });
    }
    return entries;
  };

  const handleSaveDraftAndReturn = () => {
    const aw = state.active_workout;
    if (!aw) return;
    const nowTs = Date.now();
    const newEntries = convertDraftsToEntries(aw.active_drafts, nowTs);
    if (newEntries.length === 0) {
      notify('請至少勾選完成 1 組正式組');
      return;
    }

    setState((prev) => {
      if (!prev.active_workout) return prev;
      const nextPrefs = { ...prev.exercise_prefs };
      for (const entry of newEntries) {
        const cur = nextPrefs[entry.exercise_id] ?? {
          exercise_id: entry.exercise_id,
          unit: entry.unit,
          custom_settings: {},
          deprioritized: false,
        };
        nextPrefs[entry.exercise_id] = {
          ...cur,
          unit: entry.unit,
          custom_settings: { ...cur.custom_settings, ...entry.equipment_settings },
        };
      }
      return {
        ...prev,
        exercise_prefs: nextPrefs,
        active_workout: {
          ...prev.active_workout,
          completed_entries: [...prev.active_workout.completed_entries, ...newEntries],
          active_drafts: [],
          active_tab_index: 0,
        },
      };
    });

    setClockTick(nowTs);
    setInExecutionScreen(false);
    setActiveTab('dispatch');
    notify(`已記錄 ${newEntries.length} 項動作，挑選下一台空台吧！`);
  };

  const handleFinishWorkoutSession = () => {
    const aw = state.active_workout;
    if (!aw) return;
    const nowTs = Date.now();
    const pendingEntries = convertDraftsToEntries(aw.active_drafts, nowTs);
    const allEntries = [...aw.completed_entries, ...pendingEntries];

    if (allEntries.length === 0) {
      setState((prev) => ({ ...prev, active_workout: null }));
      setInExecutionScreen(false);
      notify('未有已完成組數，已取消本次訓練');
      return;
    }

    const totalVol = Math.round(allEntries.reduce((a, e) => a + e.total_volume_kg, 0) * 10) / 10;
    const impact = computeSessionMuscleImpact(allEntries, state.sessions, nowTs);

    const finalizedSession: WorkoutSession = {
      id: aw.session_id,
      gym_id: aw.gym_id,
      gym_name: state.gyms.find((g) => g.id === aw.gym_id)?.name ?? activeGym.name,
      started_at: aw.started_at,
      ended_at: nowTs,
      total_volume_kg: totalVol,
      entries: allEntries,
      muscle_volumes_kg: impact.muscle_volumes_kg,
      muscle_drain_pct: impact.muscle_drain_pct,
    };

    setState((prev) => {
      const nextPrefs = { ...prev.exercise_prefs };
      for (const entry of pendingEntries) {
        const cur = nextPrefs[entry.exercise_id] ?? {
          exercise_id: entry.exercise_id,
          unit: entry.unit,
          custom_settings: {},
          deprioritized: false,
        };
        nextPrefs[entry.exercise_id] = {
          ...cur,
          unit: entry.unit,
          custom_settings: { ...cur.custom_settings, ...entry.equipment_settings },
        };
      }
      return {
        ...prev,
        exercise_prefs: nextPrefs,
        sessions: [...prev.sessions, finalizedSession],
        active_workout: null,
      };
    });

    setClockTick(nowTs);
    setTemporarilyOccupied([]);
    setArmFinisherManualUnlock(false);
    setInExecutionScreen(false);
    setActiveTab('status');
    notify(`訓練完成！總有效量 ${Math.round(totalVol)} kg，已更新肌群恢復度`);
  };

  const handleExportJson = () => {
    const json = serializeBackupJson(state);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    a.href = url;
    a.download = `buffgrid-backup-${dateStr}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('已匯出離線 JSON 備份檔');
  };

  const handleImportJson = (text: string) => {
    const res = parseBackupJson(text);
    if (!res.ok) {
      notify(res.error);
      return;
    }
    setState(res.state);
    setClockTick(Date.now());
    setShowSettings(false);
    notify(`還原成功！已載入 ${res.state.sessions.length} 筆訓練紀錄`);
  };

  const handleLoadSampleData = () => {
    const nowTs = Date.now();
    const samples = createSampleSessions(nowTs);
    setState((prev) => ({
      ...prev,
      sessions: samples,
      active_workout: null,
    }));
    setClockTick(nowTs);
    setShowSettings(false);
    setActiveTab('status');
    notify('已載入 3 筆示範訓練紀錄（含疲勞、恢復中與閒置光暈）');
  };

  const handleResetAllData = () => {
    if (!window.confirm('確定要清除所有本機訓練紀錄並重置為初始設定嗎？')) return;
    setState(createInitialAppState());
    setTemporarilyOccupied([]);
    setArmFinisherManualUnlock(false);
    setClockTick(Date.now());
    setShowSettings(false);
    notify('已清除本機紀錄並重置設定');
  };

  return (
    <div className="app-shell">
      {toast && (
        <div className="toast-banner" role="status">
          {toast}
        </div>
      )}

      {/* Top Header with Wolf Emblem + Settings Gear */}
      <header className="top-header">
        <div className="brand-group">
          <img src="./icons/wolf-icon.svg" alt="BuffGrid" className="brand-logo" />
          <div>
            <div className="brand-title">BuffGrid - 健身快選器</div>
            <div className="brand-sub">{activeGym.name}</div>
          </div>
        </div>

        <button
          className="icon-btn"
          aria-label="開啟設定中心"
          onClick={() => setShowSettings(true)}
        >
          <Settings size={20} />
        </button>
      </header>

      {/* Main 4-Tab Content */}
      <main className="main-content">
        {activeTab === 'status' && (
          <StatusTab
            characterId={state.settings.character_id}
            theme={theme}
            recoveryMap={recoveryMap}
            onGoToDispatch={() => setActiveTab('dispatch')}
            onBrowseMuscleExercises={(muscleId) => {
              setExerciseMuscleFilter(muscleId);
              setActiveTab('exercises');
            }}
          />
        )}

        {activeTab === 'dispatch' && (
          <DispatchTab
            theme={theme}
            gyms={state.gyms}
            activeGym={activeGym}
            onChangeGym={(gymId) => updateSettings({ active_gym_id: gymId })}
            recoveryMap={recoveryMap}
            prefs={state.exercise_prefs}
            activeWorkout={state.active_workout}
            armFinisherManualUnlock={armFinisherManualUnlock}
            onToggleArmFinisherUnlock={() => setArmFinisherManualUnlock((v) => !v)}
            temporarilyOccupied={temporarilyOccupied}
            onToggleOccupiedEquipment={(eqId) =>
              setTemporarilyOccupied((prev) =>
                prev.includes(eqId) ? prev.filter((id) => id !== eqId) : [...prev, eqId]
              )
            }
            onStartSingleExercise={handleStartSingle}
            onStartSuperset={handleStartSuperset}
            onResumeActiveDraft={() => setInExecutionScreen(true)}
            onFinishWorkoutSession={handleFinishWorkoutSession}
          />
        )}

        {activeTab === 'exercises' && (
          <ExercisesTab
            theme={theme}
            characterId={state.settings.character_id}
            prefs={state.exercise_prefs}
            initialMuscleFilter={exerciseMuscleFilter}
            onClearMuscleFilter={() => setExerciseMuscleFilter(null)}
            onUpdateExercisePref={updateExercisePref}
            onStartSingleExercise={handleStartSingle}
          />
        )}

        {activeTab === 'history' && (
          <HistoryTab
            theme={theme}
            sessions={state.sessions}
            recoveryMap={recoveryMap}
            onDeleteSession={(id) => {
              setState((prev) => ({
                ...prev,
                sessions: prev.sessions.filter((s) => s.id !== id),
              }));
              setClockTick(Date.now());
              notify('已刪除該筆訓練紀錄');
            }}
            onLoadSampleData={handleLoadSampleData}
          />
        )}
      </main>

      {/* Bottom 4-Tab Navigation Bar */}
      <nav className="bottom-nav" aria-label="主分頁導覽">
        <button
          className={`nav-item ${activeTab === 'status' ? 'active' : ''}`}
          onClick={() => setActiveTab('status')}
        >
          <Activity size={20} />
          <span>狀態</span>
        </button>
        <button
          className={`nav-item ${activeTab === 'dispatch' ? 'active' : ''}`}
          onClick={() => setActiveTab('dispatch')}
        >
          <Dumbbell size={20} />
          <span>訓練</span>
          {state.active_workout && <span className="nav-badge-dot" />}
        </button>
        <button
          className={`nav-item ${activeTab === 'exercises' ? 'active' : ''}`}
          onClick={() => setActiveTab('exercises')}
        >
          <BookOpen size={20} />
          <span>動作</span>
        </button>
        <button
          className={`nav-item ${activeTab === 'history' ? 'active' : ''}`}
          onClick={() => setActiveTab('history')}
        >
          <History size={20} />
          <span>紀錄</span>
        </button>
      </nav>

      {/* Fullscreen Workout Execution Screen (2B) */}
      {inExecutionScreen && state.active_workout && state.active_workout.active_drafts.length > 0 && (
        <ActiveWorkoutScreen
          theme={theme}
          settings={state.settings}
          activeWorkout={state.active_workout}
          onUpdateDraft={handleUpdateDraft}
          onSwitchTab={(idx) =>
            setState((prev) =>
              prev.active_workout
                ? { ...prev, active_workout: { ...prev.active_workout, active_tab_index: idx } }
                : prev
            )
          }
          onResetRestTimer={() =>
            setState((prev) =>
              prev.active_workout
                ? {
                    ...prev,
                    active_workout: {
                      ...prev.active_workout,
                      rest_timer_started_at: Date.now(),
                    },
                  }
                : prev
            )
          }
          onSaveDraftAndReturn={handleSaveDraftAndReturn}
          onBackToDispatch={() => setInExecutionScreen(false)}
          onFinishWorkoutSession={handleFinishWorkoutSession}
        />
      )}

      {/* Top-Right Gear Settings Modal */}
      {showSettings && (
        <SettingsModal
          theme={theme}
          settings={state.settings}
          gyms={state.gyms}
          onClose={() => setShowSettings(false)}
          onUpdateSettings={updateSettings}
          onUpdateGyms={(nextGyms) => setState((prev) => ({ ...prev, gyms: nextGyms }))}
          onExportJson={handleExportJson}
          onImportJson={handleImportJson}
          onLoadSampleData={handleLoadSampleData}
          onResetAllData={handleResetAllData}
        />
      )}
    </div>
  );
}

export default App;
