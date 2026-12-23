import { useMemo, useState } from 'react';
import { Activity, ChevronRight, Clock, Shield, Sparkles, X } from 'lucide-react';
import { MUSCLES } from '../data/registry';
import {
  computeVisualZoneSummaries,
  getRecoveryColor,
  type VisualZoneSummary,
} from '../engine/recovery';
import type { MuscleRecoveryStatus, MuscleTier, ThemeConfig } from '../types/domain';
import { CharacterDiagram } from './CharacterDiagram';

interface StatusTabProps {
  characterId: string;
  theme: ThemeConfig;
  recoveryMap: Record<string, MuscleRecoveryStatus>;
  onGoToDispatch: () => void;
  onBrowseMuscleExercises: (muscleId: string) => void;
}

const TIER_TABS: Array<{ key: MuscleTier; label: string; sub: string }> = [
  { key: 'large', label: '大肌群', sub: '72h' },
  { key: 'small', label: '小肌群', sub: '48h' },
  { key: 'modifier_core', label: '修飾／核心', sub: '36h/24h' },
];

function formatHours(hours: number): string {
  if (hours <= 0) return '已滿血';
  if (hours < 24) return `${Math.ceil(hours)} 小時`;
  const days = Math.floor(hours / 24);
  const rem = Math.round(hours % 24);
  return rem > 0 ? `${days} 天 ${rem} 小時` : `${days} 天`;
}

export function StatusTab({
  characterId,
  theme,
  recoveryMap,
  onGoToDispatch,
  onBrowseMuscleExercises,
}: StatusTabProps) {
  const [tierTab, setTierTab] = useState<MuscleTier>('large');
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);
  const [selectedDeepId, setSelectedDeepId] = useState<string | null>(null);

  const zoneSummaries = useMemo(() => computeVisualZoneSummaries(recoveryMap), [recoveryMap]);

  const deepMuscles = useMemo(
    () => MUSCLES.filter((m) => m.is_deep).map((m) => recoveryMap[m.id]).filter(Boolean),
    [recoveryMap]
  );

  const overdueList = useMemo(
    () =>
      Object.values(recoveryMap)
        .filter((s) => s.is_idle_overdue)
        .sort((a, b) => b.idle_hours - a.idle_hours),
    [recoveryMap]
  );

  const fullReadyNonArm = useMemo(
    () =>
      Object.values(recoveryMap)
        .filter((s) => s.recovery_pct >= 85 && !s.muscle.is_arm_finisher)
        .sort((a, b) => {
          if (a.is_idle_overdue !== b.is_idle_overdue) return a.is_idle_overdue ? -1 : 1;
          return b.recovery_pct - a.recovery_pct;
        }),
    [recoveryMap]
  );

  const fatiguedList = useMemo(
    () => Object.values(recoveryMap).filter((s) => s.recovery_pct < 85),
    [recoveryMap]
  );

  const tierMuscles = useMemo(
    () =>
      MUSCLES.filter((m) => m.tier === tierTab)
        .map((m) => recoveryMap[m.id])
        .filter(Boolean)
        .sort((a, b) => a.recovery_pct - b.recovery_pct),
    [recoveryMap, tierTab]
  );

  const activeInspect: { title: string; items: MuscleRecoveryStatus[] } | null = useMemo(() => {
    if (selectedDeepId && recoveryMap[selectedDeepId]) {
      const st = recoveryMap[selectedDeepId];
      return { title: `🛡️ ${st.muscle.name_zh}`, items: [st] };
    }
    if (selectedZoneId && zoneSummaries[selectedZoneId]) {
      const z: VisualZoneSummary = zoneSummaries[selectedZoneId];
      return { title: z.label, items: z.sub_muscles };
    }
    return null;
  }, [selectedDeepId, selectedZoneId, recoveryMap, zoneSummaries]);

  return (
    <>
      {/* Top Priority Summary Banner */}
      <section className="card card-accent">
        <div className="section-header" style={{ marginBottom: 8 }}>
          <div className="section-title">
            <Sparkles size={16} color={theme.accent_primary} />
            今日肌群戰備摘要
          </div>
          <button className="btn btn-primary btn-sm" onClick={onGoToDispatch}>
            空台快選 <ChevronRight size={14} />
          </button>
        </div>

        {overdueList.length > 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ fontSize: 12, color: theme.muscle_gradient.idle_glow, fontWeight: 700 }}>
              ✨ 閒置過久急需開練（{overdueList.length} 條肌群滿血待機超時）：
            </div>
            <div className="chip-row">
              {overdueList.slice(0, 6).map((s) => (
                <button
                  key={s.muscle.id}
                  className="chip overdue"
                  onClick={() => {
                    if (s.muscle.is_deep) {
                      setSelectedZoneId(null);
                      setSelectedDeepId(s.muscle.id);
                    } else if (s.muscle.svg_zone_id) {
                      setSelectedDeepId(null);
                      setSelectedZoneId(s.muscle.svg_zone_id);
                    }
                  }}
                >
                  {s.muscle.short_name} · 待機 {Math.floor(s.idle_hours / 24)}天
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div className="muted">
              滿血可戰主力肌群 <strong style={{ color: 'var(--text-primary)' }}>{fullReadyNonArm.length}</strong> 項
              {fatiguedList.length > 0
                ? ` · 恢復冷卻中 ${fatiguedList.length} 項`
                : ' · 全身滿血待命中！點擊角色任一肌群檢視解剖明細'}
            </div>
            <div className="chip-row">
              {fullReadyNonArm.slice(0, 5).map((s) => (
                <span key={s.muscle.id} className="badge badge-accent">
                  {s.muscle.short_name} {s.recovery_pct}%
                </span>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Interactive Sandwich SVG Character View */}
      <section>
        <CharacterDiagram
          characterId={characterId}
          theme={theme}
          zoneSummaries={zoneSummaries}
          selectedZoneId={selectedZoneId}
          onSelectZone={(zoneId) => {
            setSelectedDeepId(null);
            setSelectedZoneId(zoneId);
          }}
        />
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginTop: 6,
            padding: '0 4px',
          }}
        >
          <span className="muted">點擊角色肌群檢視細分束％與基準</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11 }}>
            <span style={{ color: theme.muscle_gradient.fatigued_0 }}>0% 疲勞</span>
            <span
              style={{
                width: 48,
                height: 6,
                borderRadius: 99,
                display: 'inline-block',
                background: `linear-gradient(90deg, ${theme.muscle_gradient.fatigued_0}, ${theme.muscle_gradient.mid_65}, ${theme.muscle_gradient.full_100})`,
              }}
            />
            <span style={{ color: theme.muscle_gradient.full_100 }}>100% 滿血</span>
          </div>
        </div>
      </section>

      {/* Deep & Core Stability Capsules */}
      <section className="card" style={{ padding: '12px 12px 10px' }}>
        <div className="section-header" style={{ marginBottom: 8 }}>
          <div className="section-title">
            <Shield size={15} color={theme.accent_primary} />
            深層與核心穩定狀態
          </div>
          <span className="muted">5 條關鍵深層肌</span>
        </div>
        <div className="deep-capsule-grid">
          {deepMuscles.map((st) => {
            const col = getRecoveryColor(st.recovery_pct, theme.muscle_gradient);
            return (
              <button
                key={st.muscle.id}
                className={`deep-capsule ${st.is_idle_overdue ? 'is-overdue' : ''}`}
                onClick={() => {
                  setSelectedZoneId(null);
                  setSelectedDeepId(st.muscle.id);
                }}
              >
                <span className="status-dot" style={{ background: col }} />
                <span>{st.muscle.short_name}</span>
                <span style={{ color: col }}>{st.recovery_pct}%</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Tiered Recovery Progress List */}
      <section className="card">
        <div className="section-header">
          <div className="section-title">
            <Activity size={15} color={theme.accent_primary} />
            分級恢復進度清單（共 {MUSCLES.length} 條）
          </div>
        </div>

        <div className="segmented" style={{ marginBottom: 12 }}>
          {TIER_TABS.map((t) => (
            <button
              key={t.key}
              className={`segmented-btn ${tierTab === t.key ? 'active' : ''}`}
              onClick={() => setTierTab(t.key)}
            >
              {t.label} <span style={{ opacity: 0.72, fontSize: 10 }}>({t.sub})</span>
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {tierMuscles.map((st) => {
            const col = getRecoveryColor(st.recovery_pct, theme.muscle_gradient);
            return (
              <div
                key={st.muscle.id}
                onClick={() => {
                  if (st.muscle.is_deep) {
                    setSelectedZoneId(null);
                    setSelectedDeepId(st.muscle.id);
                  } else if (st.muscle.svg_zone_id) {
                    setSelectedDeepId(null);
                    setSelectedZoneId(st.muscle.svg_zone_id);
                  }
                }}
                style={{ cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 5 }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    fontSize: 13,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
                    <span>{st.muscle.name_zh}</span>
                    {st.muscle.is_deep && <span className="badge">深層</span>}
                    {st.is_idle_overdue && <span className="badge badge-accent">閒置過久</span>}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span className="muted" style={{ fontSize: 11 }}>
                      {st.hours_to_full > 0
                        ? `約 ${formatHours(st.hours_to_full)} 滿血`
                        : st.last_trained_at
                          ? `待機 ${formatHours(st.idle_hours)}`
                          : '待命'}
                    </span>
                    <span style={{ fontWeight: 800, color: col, minWidth: 38, textAlign: 'right' }}>
                      {st.recovery_pct}%
                    </span>
                  </div>
                </div>
                <div className="progress-track">
                  <div
                    className="progress-fill"
                    style={{ width: `${st.recovery_pct}%`, background: col }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Bottom Sheet: Muscle Zone Sub-Head Detail Inspector */}
      {activeInspect && (
        <div
          className="modal-backdrop"
          onClick={() => {
            setSelectedZoneId(null);
            setSelectedDeepId(null);
          }}
        >
          <div className="bottom-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="section-header" style={{ marginBottom: 0 }}>
              <div>
                <div style={{ fontSize: 17, fontWeight: 900 }}>{activeInspect.title}</div>
                <div className="muted">
                  {activeInspect.items.length > 1
                    ? `視覺合併區塊，含 ${activeInspect.items.length} 個獨立計算子肌束`
                    : activeInspect.items[0].muscle.name_en}
                </div>
              </div>
              <button
                className="icon-btn"
                aria-label="關閉明細"
                onClick={() => {
                  setSelectedZoneId(null);
                  setSelectedDeepId(null);
                }}
              >
                <X size={18} />
              </button>
            </div>

            {activeInspect.items.map((st) => {
              const col = getRecoveryColor(st.recovery_pct, theme.muscle_gradient);
              const baselineLabel =
                st.baseline_source === 'rolling_30d'
                  ? `30天平均（${st.rolling_30d_count}筆）`
                  : st.baseline_source === 'comeback_85pct'
                    ? '復出緩衝（85%）'
                    : '分級預設基準';
              return (
                <div key={st.muscle.id} className="card-elevated" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <div style={{ fontWeight: 800, fontSize: 14 }}>{st.muscle.name_zh}</div>
                      <div className="muted" style={{ fontSize: 11 }}>{st.muscle.name_en}</div>
                    </div>
                    <div style={{ fontSize: 22, fontWeight: 900, color: col }}>{st.recovery_pct}%</div>
                  </div>

                  <div className="progress-track">
                    <div className="progress-fill" style={{ width: `${st.recovery_pct}%`, background: col }} />
                  </div>

                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                    {st.muscle.anatomy_note}
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 12 }}>
                    <div className="card" style={{ padding: 9 }}>
                      <div className="muted" style={{ fontSize: 11, display: 'flex', alignItems: 'center', gap: 4 }}>
                        <Clock size={12} /> 滿血冷卻 ({st.muscle.cooldown_hours}h)
                      </div>
                      <div style={{ fontWeight: 800, marginTop: 3 }}>
                        {st.hours_to_full > 0 ? `還需 ${formatHours(st.hours_to_full)}` : '已完全恢復'}
                      </div>
                    </div>
                    <div className="card" style={{ padding: 9 }}>
                      <div className="muted" style={{ fontSize: 11 }}>{baselineLabel}</div>
                      <div style={{ fontWeight: 800, marginTop: 3 }}>{st.baseline_kg} kg</div>
                    </div>
                  </div>

                  <button
                    className="btn btn-secondary btn-sm btn-full"
                    onClick={() => {
                      setSelectedZoneId(null);
                      setSelectedDeepId(null);
                      onBrowseMuscleExercises(st.muscle.id);
                    }}
                  >
                    檢視「{st.muscle.short_name}」相關參考書動作 <ChevronRight size={14} />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
}
