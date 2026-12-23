import { useEffect, useMemo, useRef } from 'react';
import { CHARACTER_SVG_MAP, MUSCLE_MAP } from '../data/registry';
import { getRecoveryColor, type VisualZoneSummary } from '../engine/recovery';
import type { ExerciseMuscleWeight, ThemeConfig } from '../types/domain';

interface CharacterDiagramProps {
  characterId: string;
  svgMap?: Record<string, string>;
  theme: ThemeConfig;
  /** Full recovery interactive mode */
  zoneSummaries?: Record<string, VisualZoneSummary>;
  selectedZoneId?: string | null;
  onSelectZone?: (zoneId: string) => void;
  /** Mini exercise fallback highlight mode (when no real photo in media slot) */
  highlightMuscles?: ExerciseMuscleWeight[];
  compact?: boolean;
}

export function CharacterDiagram({
  characterId,
  svgMap,
  theme,
  zoneSummaries,
  selectedZoneId,
  onSelectZone,
  highlightMuscles,
  compact = false,
}: CharacterDiagramProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const resolvedMap = svgMap ?? CHARACTER_SVG_MAP;
  const svgMarkup = resolvedMap[characterId] ?? resolvedMap.lycan ?? CHARACTER_SVG_MAP.lycan ?? '';

  const exerciseZoneWeights = useMemo(() => {
    if (!highlightMuscles) return null;
    const map: Record<string, number> = {};
    for (const item of highlightMuscles) {
      const m = MUSCLE_MAP[item.muscle_id];
      if (!m?.svg_zone_id) continue;
      map[m.svg_zone_id] = Math.max(map[m.svg_zone_id] ?? 0, item.weight);
    }
    return map;
  }, [highlightMuscles]);

  useEffect(() => {
    const root = containerRef.current;
    if (!root) return;
    const zones = root.querySelectorAll<SVGGElement>('#muscle-fill-layer [data-zone]');

    zones.forEach((el) => {
      const zoneId = el.getAttribute('data-zone');
      if (!zoneId) return;

      el.classList.remove('is-selected', 'is-overdue');

      if (exerciseZoneWeights) {
        const w = exerciseZoneWeights[zoneId] ?? 0;
        if (w >= 0.9) {
          el.style.fill = theme.accent_primary;
          el.style.fillOpacity = '0.96';
        } else if (w > 0) {
          el.style.fill = theme.accent_secondary;
          el.style.fillOpacity = String(Math.max(0.42, Math.min(0.85, w)));
        } else {
          el.style.fill = '#2a3242';
          el.style.fillOpacity = '0.55';
        }
        el.style.cursor = 'default';
        return;
      }

      const summary = zoneSummaries?.[zoneId];
      if (summary) {
        el.style.fill = getRecoveryColor(summary.recovery_pct, theme.muscle_gradient);
        el.style.fillOpacity = '0.92';
        if (summary.is_idle_overdue) {
          el.classList.add('is-overdue');
        }
      } else {
        el.style.fill = theme.muscle_gradient.full_100;
        el.style.fillOpacity = '0.88';
      }

      if (selectedZoneId && selectedZoneId === zoneId) {
        el.classList.add('is-selected');
      }
      el.style.cursor = onSelectZone ? 'pointer' : 'default';
    });
  }, [svgMarkup, zoneSummaries, selectedZoneId, theme, exerciseZoneWeights, onSelectZone]);

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!onSelectZone || exerciseZoneWeights) return;
    const target = e.target as Element | null;
    const zoneEl = target?.closest?.('[data-zone]');
    const zoneId = zoneEl?.getAttribute('data-zone');
    if (zoneId) {
      onSelectZone(zoneId);
    }
  };

  return (
    <div
      ref={containerRef}
      onClick={handleClick}
      className="character-stage"
      style={compact ? { padding: '6px 4px', maxHeight: '230px' } : undefined}
      dangerouslySetInnerHTML={{ __html: svgMarkup }}
    />
  );
}
