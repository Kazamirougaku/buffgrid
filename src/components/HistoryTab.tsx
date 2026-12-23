import { useMemo, useState } from 'react';
import { BarChart3, Calendar, History, Trash2 } from 'lucide-react';
import { MUSCLE_UI_GROUPS, getMuscleUiGroup, type MuscleUiGroupId } from '../data/muscleGroups';
import { EXERCISE_MAP, MUSCLES } from '../data/registry';
import { getRecoveryColor } from '../engine/recovery';
import type { MuscleRecoveryStatus, ThemeConfig, WorkoutSession } from '../types/domain';

interface HistoryTabProps {
  theme: ThemeConfig;
  sessions: WorkoutSession[];
  recoveryMap: Record<string, MuscleRecoveryStatus>;
  onDeleteSession: (sessionId: string) => void;
  onLoadSampleData: () => void;
}

function formatDate(ts: number): string {
  const d = new Date(ts);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${d.getFullYear()}/${mm}/${dd} ${hh}:${min}`;
}

export function HistoryTab({
  theme,
  sessions,
  recoveryMap,
  onDeleteSession,
  onLoadSampleData,
}: HistoryTabProps) {
  const [subTab, setSubTab] = useState<'logs' | 'baselines'>('logs');
  const [groupFilter, setGroupFilter] = useState<'all' | MuscleUiGroupId>('all');

  const sortedSessions = useMemo(
    () => [...sessions].sort((a, b) => b.ended_at - a.ended_at),
    [sessions]
  );

  const baselineList = useMemo(
    () => MUSCLES.map((m) => recoveryMap[m.id]).filter(Boolean),
    [recoveryMap]
  );

  const dynamicBaselineCount = useMemo(
    () => baselineList.filter((b) => b.baseline_source === 'rolling_30d').length,
    [baselineList]
  );

  const groupedBaselines = useMemo(() => {
    const groups =
      groupFilter === 'all'
        ? MUSCLE_UI_GROUPS
        : MUSCLE_UI_GROUPS.filter((g) => g.id === groupFilter);

    return groups
      .map((grp) => ({
        ...grp,
        items: baselineList
          .filter((st) => getMuscleUiGroup(st.muscle) === grp.id)
          .sort((a, b) => b.baseline_kg - a.baseline_kg),
      }))
      .filter((g) => g.items.length > 0);
  }, [baselineList, groupFilter]);

  return (
    <>
      <section className="card">
        <div className="section-header" style={{ marginBottom: 10 }}>
          <div className="section-title">
            <History size={16} color={theme.accent_primary} />
            訓練紀錄與 30 天基準
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <span className="badge badge-accent">{sessions.length} 次訓練</span>
            <span className="badge">
              動態基準 {dynamicBaselineCount}/{MUSCLES.length}
            </span>
          </div>
        </div>

        <div className="segmented">
          <button
            className={`segmented-btn ${subTab === 'logs' ? 'active' : ''}`}
            onClick={() => setSubTab('logs')}
          >
            <Calendar size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
            訓練日誌
          </button>
          <button
            className={`segmented-btn ${subTab === 'baselines' ? 'active' : ''}`}
            onClick={() => setSubTab('baselines')}
          >
            <BarChart3 size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
            30 天基準量
          </button>
        </div>
      </section>

      {subTab === 'logs' ? (
        sortedSessions.length === 0 ? (
          <section className="card" style={{ textAlign: 'center', padding: 26, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ fontWeight: 800, fontSize: 15 }}>尚無訓練紀錄</div>
            <div className="muted">
              切至「訓練」分頁選擇目標空機台開始紀錄，或載入 3 筆範例紀錄驗證恢復狀態與基準。
            </div>
            <button className="btn btn-secondary btn-sm" onClick={onLoadSampleData} style={{ alignSelf: 'center' }}>
              載入範例紀錄
            </button>
          </section>
        ) : (
          sortedSessions.map((session) => {
            const mins = Math.max(1, Math.round((session.ended_at - session.started_at) / 60_000));
            return (
              <section key={session.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                  <div>
                    <div style={{ fontWeight: 900, fontSize: 14 }}>{formatDate(session.ended_at)}</div>
                    <div className="muted">
                      {session.gym_name} · 時長 {mins} 分 · 有效量{' '}
                      <strong style={{ color: theme.accent_primary }}>
                        {Math.round(session.total_volume_kg).toLocaleString()} kg
                      </strong>
                    </div>
                  </div>
                  <button
                    className="icon-btn"
                    style={{ width: 32, height: 32 }}
                    aria-label="刪除此筆紀錄"
                    onClick={() => onDeleteSession(session.id)}
                  >
                    <Trash2 size={14} color="var(--accent-secondary)" />
                  </button>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {session.entries.map((entry) => {
                    const ex = EXERCISE_MAP[entry.exercise_id];
                    const workingSets = entry.sets.filter((s) => !s.is_warmup && s.completed);
                    return (
                      <div key={entry.id} className="card-elevated" style={{ padding: '8px 10px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                          <strong>{ex?.names.zh ?? entry.exercise_id}</strong>
                          <span className="badge">
                            {entry.effort === 'had_reserve' ? '💪 有餘力' : '👌 剛好'}
                          </span>
                        </div>
                        <div className="muted" style={{ marginTop: 4, fontSize: 11 }}>
                          {workingSets
                            .map((s) => `${s.weight}${entry.unit}×${s.reps}`)
                            .join(' / ') || '無正式組'}{' '}
                          · 有效量 {entry.total_volume_kg} kg
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })
        )
      ) : (
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="muted">
            依過去 30 天移動算術平均計算單次基準；中斷逾 30 天則採最近一筆 × 85% 復出緩衝。
          </div>

          {/* 5-Category Muscle Filter Pills */}
          <div className="chip-row">
            <button
              type="button"
              className={`chip ${groupFilter === 'all' ? 'active' : ''}`}
              onClick={() => setGroupFilter('all')}
            >
              全部
            </button>
            {MUSCLE_UI_GROUPS.map((g) => (
              <button
                key={g.id}
                type="button"
                className={`chip ${groupFilter === g.id ? 'active' : ''}`}
                onClick={() => setGroupFilter(g.id)}
              >
                {g.label}
              </button>
            ))}
          </div>

          {groupedBaselines.map((grp) => (
            <div key={grp.id} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontSize: 12, fontWeight: 800, color: theme.accent_primary, paddingLeft: 2 }}>
                {grp.label}（{grp.items.length}）
              </div>
              {grp.items.map((st) => {
                const col = getRecoveryColor(st.recovery_pct, theme.muscle_gradient);
                const sourceBadge =
                  st.baseline_source === 'rolling_30d'
                    ? `30天平均 (${st.rolling_30d_count}筆)`
                    : st.baseline_source === 'comeback_85pct'
                      ? '復出緩衝 85%'
                      : '預設初始值';
                return (
                  <div key={st.muscle.id} className="card-elevated" style={{ padding: 10 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div style={{ fontWeight: 800, fontSize: 13 }}>{st.muscle.name_zh}</div>
                      <div style={{ fontWeight: 900, color: theme.accent_primary }}>{st.baseline_kg} kg</div>
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        marginTop: 5,
                        fontSize: 11,
                      }}
                    >
                      <span className="badge">{sourceBadge}</span>
                      <span style={{ color: col, fontWeight: 700 }}>
                        恢復 {st.recovery_pct}%
                        {st.last_volume_kg > 0 ? ` · 上次 ${Math.round(st.last_volume_kg)} kg` : ''}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
        </section>
      )}
    </>
  );
}
