import { DEFAULT_GYMS, DEFAULT_SETTINGS } from '../data/registry';
import type { AppDataState } from '../types/domain';

const DB_NAME = 'BuffGridDB';
const DB_VERSION = 1;
const STORE_NAME = 'app_state';
const ROOT_KEY = 'root';
const LS_FALLBACK_KEY = 'buffgrid_state_v1';

export function createInitialAppState(): AppDataState {
  return {
    version: 1,
    settings: { ...DEFAULT_SETTINGS },
    gyms: DEFAULT_GYMS.map((g) => ({
      ...g,
      equipment_stock: { ...g.equipment_stock },
    })),
    sessions: [],
    exercise_prefs: {},
    active_workout: null,
  };
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function mergeWithDefaults(raw: Partial<AppDataState>): AppDataState {
  const initial = createInitialAppState();
  return {
    version: 1,
    settings: {
      ...initial.settings,
      ...(raw.settings ?? {}),
    },
    gyms: Array.isArray(raw.gyms) && raw.gyms.length > 0 ? raw.gyms : initial.gyms,
    sessions: Array.isArray(raw.sessions) ? raw.sessions : [],
    exercise_prefs: raw.exercise_prefs && typeof raw.exercise_prefs === 'object' ? raw.exercise_prefs : {},
    active_workout: raw.active_workout ?? null,
  };
}

export async function loadAppState(): Promise<AppDataState> {
  try {
    const db = await openDatabase();
    const loaded = await new Promise<AppDataState | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(ROOT_KEY);
      req.onsuccess = () => resolve(req.result as AppDataState | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (loaded) {
      return mergeWithDefaults(loaded);
    }
  } catch {
    // Fall back to LocalStorage
  }

  try {
    if (typeof localStorage !== 'undefined') {
      const str = localStorage.getItem(LS_FALLBACK_KEY);
      if (str) {
        return mergeWithDefaults(JSON.parse(str) as Partial<AppDataState>);
      }
    }
  } catch {
    // Ignore parse error
  }

  return createInitialAppState();
}

export async function saveAppState(state: AppDataState): Promise<void> {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(state));
    }
  } catch {
    // Ignore quota errors on LS mirror
  }

  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(state, ROOT_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
    db.close();
  } catch {
    // LS already saved
  }
}

export function serializeBackupJson(state: AppDataState): string {
  const payload = {
    app: 'BuffGrid',
    exported_at: new Date().toISOString(),
    schema_version: 1,
    data: {
      ...state,
      active_workout: null, // backups store clean resting state
    },
  };
  return JSON.stringify(payload, null, 2);
}

export function parseBackupJson(jsonText: string): { ok: true; state: AppDataState } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(jsonText) as Record<string, unknown>;
    const candidate = (parsed.app === 'BuffGrid' && parsed.data ? parsed.data : parsed) as Partial<AppDataState>;

    if (!candidate || typeof candidate !== 'object') {
      return { ok: false, error: 'JSON 結構無效：找不到根物件' };
    }
    if (!candidate.settings || !Array.isArray(candidate.gyms) || !Array.isArray(candidate.sessions)) {
      return { ok: false, error: '備份格式不符：缺少 settings、gyms 或 sessions 欄位' };
    }

    return { ok: true, state: mergeWithDefaults(candidate) };
  } catch (err) {
    return {
      ok: false,
      error: `JSON 解析失敗：${err instanceof Error ? err.message : '未知錯誤'}`,
    };
  }
}
