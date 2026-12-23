import { useEffect, useMemo, useState } from 'react';
import { EQUIPMENT_LIST as BUNDLED_EQUIPMENT } from '../data/registry';
import type { EquipmentDefinition } from '../types/domain';

/**
 * Dynamically loads aggregated equipment from `/data/equipment/all.json` at runtime
 * so adding a new JSON file into `/data/equipment/` shows up live on refresh,
 * with fallback to bundled equipment offline or in test environments.
 */
export function useEquipment() {
  const [equipmentList, setEquipmentList] = useState<EquipmentDefinition[]>(BUNDLED_EQUIPMENT);

  useEffect(() => {
    let active = true;
    async function loadRuntimeEquipment() {
      try {
        const res = await fetch(`./data/equipment/all.json?t=${Date.now()}`, {
          cache: 'no-store',
        });
        if (!res.ok) return;
        const parsed = (await res.json()) as EquipmentDefinition[];
        if (active && Array.isArray(parsed) && parsed.length > 0) {
          setEquipmentList(parsed);
        }
      } catch {
        // Keep bundled fallback
      }
    }
    loadRuntimeEquipment();
    return () => {
      active = false;
    };
  }, []);

  const equipmentMap = useMemo(
    () => Object.fromEntries(equipmentList.map((eq) => [eq.id, eq])),
    [equipmentList]
  );

  return { equipmentList, equipmentMap };
}
