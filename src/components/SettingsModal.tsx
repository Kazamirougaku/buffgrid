import { useEffect, useRef, useState } from 'react';
import {
  Building2,
  Database,
  Download,
  Minus,
  Palette,
  Plus,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { THEMES } from '../data/registry';
import { roundHalf } from '../engine/units';
import type {
  CharacterDefinition,
  EquipmentDefinition,
  EquipmentStockLevel,
  GymProfile,
  ThemeConfig,
  UserSettings,
} from '../types/domain';

interface SettingsModalProps {
  theme: ThemeConfig;
  characters: CharacterDefinition[];
  equipmentList: EquipmentDefinition[];
  settings: UserSettings;
  gyms: GymProfile[];
  onClose: () => void;
  onRefreshCharacters: () => void;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onUpdateGyms: (gyms: GymProfile[]) => void;
  onExportJson: () => void;
  onImportJson: (text: string) => void;
  onLoadSampleData: () => void;
  onResetAllData: () => void;
}

const STOCK_LABELS: Record<EquipmentStockLevel, string> = {
  0: '無 (排除)',
  1: '稀缺 (1台)',
  2: '少量 (2台)',
  3: '充足 (3+)',
};

const PLATE_OPTIONS = [25, 20, 15, 10, 5, 2.5, 1.25, 0.5];

export function SettingsModal({
  theme,
  characters,
  equipmentList,
  settings,
  gyms,
  onClose,
  onRefreshCharacters,
  onUpdateSettings,
  onUpdateGyms,
  onExportJson,
  onImportJson,
  onLoadSampleData,
  onResetAllData,
}: SettingsModalProps) {
  // Swapped order: 場地 first, 外觀 second
  const [section, setSection] = useState<'gyms' | 'appearance' | 'params' | 'backup'>('gyms');
  const [editingGymId, setEditingGymId] = useState<string>(settings.active_gym_id || gyms[0]?.id);
  const [newGymName, setNewGymName] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    onRefreshCharacters();
  }, [onRefreshCharacters]);

  const editingGym = gyms.find((g) => g.id === editingGymId) ?? gyms[0];
  const trainingEquipmentList = equipmentList.filter((eq) => eq.id !== 'stretch_props');

  const handleSetStock = (equipmentId: string, level: EquipmentStockLevel) => {
    if (!editingGym) return;
    const nextGyms = gyms.map((g) =>
      g.id === editingGym.id
        ? { ...g, equipment_stock: { ...g.equipment_stock, [equipmentId]: level } }
        : g
    );
    onUpdateGyms(nextGyms);
  };

  const handleAddGym = () => {
    const trimmed = newGymName.trim();
    if (!trimmed) return;
    const id = `gym_${Date.now()}`;
    const nextGym: GymProfile = {
      id,
      name: trimmed,
      note: '自訂場地',
      equipment_stock: Object.fromEntries(equipmentList.map((eq) => [eq.id, 1])) as Record<
        string,
        EquipmentStockLevel
      >,
    };
    onUpdateGyms([...gyms, nextGym]);
    setEditingGymId(id);
    setNewGymName('');
  };

  const handleDeleteGym = (id: string) => {
    if (gyms.length <= 1) return;
    const next = gyms.filter((g) => g.id !== id);
    onUpdateGyms(next);
    if (settings.active_gym_id === id) {
      onUpdateSettings({ active_gym_id: next[0].id });
    }
    setEditingGymId(next[0].id);
  };

  const togglePlateSpec = (plate: number) => {
    const exists = settings.available_plates_kg.includes(plate);
    const next = exists
      ? settings.available_plates_kg.filter((p) => p !== plate)
      : [...settings.available_plates_kg, plate].sort((a, b) => b - a);
    if (next.length > 0) {
      onUpdateSettings({ available_plates_kg: next });
    }
  };

  const handleFileImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onImportJson(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="bottom-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="section-header" style={{ marginBottom: 0, alignItems: 'center' }}>
          <div style={{ fontSize: 17, fontWeight: 900 }}>設定中心</div>
          <button className="icon-btn-compact" aria-label="關閉設定" onClick={onClose}>
            <X size={14} />
          </button>
        </div>

        <div className="segmented">
          <button
            className={`segmented-btn ${section === 'gyms' ? 'active' : ''}`}
            onClick={() => setSection('gyms')}
          >
            <Building2 size={12} /> 場地
          </button>
          <button
            className={`segmented-btn ${section === 'appearance' ? 'active' : ''}`}
            onClick={() => {
              setSection('appearance');
              onRefreshCharacters();
            }}
          >
            <Palette size={12} /> 外觀
          </button>
          <button
            className={`segmented-btn ${section === 'params' ? 'active' : ''}`}
            onClick={() => setSection('params')}
          >
            <Sliders size={12} /> 參數
          </button>
          <button
            className={`segmented-btn ${section === 'backup' ? 'active' : ''}`}
            onClick={() => setSection('backup')}
          >
            <Database size={12} /> 備份
          </button>
        </div>

        {/* 1. Gym Profiles & Equipment Stock Quantities */}
        {section === 'gyms' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input
                type="text"
                className="input-field"
                style={{ flex: 1, minWidth: 0 }}
                placeholder="新增健身房名稱（如：公司旁健工）"
                value={newGymName}
                onChange={(e) => setNewGymName(e.target.value)}
              />
              <button
                className="btn btn-primary btn-sm"
                style={{ whiteSpace: 'nowrap', flexShrink: 0, minWidth: 76 }}
                onClick={handleAddGym}
              >
                <Plus size={14} /> 新增
              </button>
            </div>

            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <select
                className="select-field"
                value={editingGym?.id ?? ''}
                onChange={(e) => setEditingGymId(e.target.value)}
              >
                {gyms.map((g) => (
                  <option key={g.id} value={g.id}>
                    編輯場地：{g.name}
                  </option>
                ))}
              </select>
              {gyms.length > 1 && editingGym && (
                <button
                  className="icon-btn"
                  aria-label="刪除此場地"
                  onClick={() => handleDeleteGym(editingGym.id)}
                >
                  <Trash2 size={15} color="var(--accent-secondary)" />
                </button>
              )}
            </div>

            {editingGym && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div className="muted">
                  設為「無 (排除)」的器材將自動不出現於該場地推薦清單中：
                </div>
                {trainingEquipmentList.map((eq) => {
                  const lvl = (editingGym.equipment_stock[eq.id] ??
                    (editingGym.id === 'commercial_full' ? 1 : 0)) as EquipmentStockLevel;
                  return (
                    <div
                      key={eq.id}
                      className="card-elevated"
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 8,
                        padding: '8px 10px',
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 13 }}>{eq.name}</div>
                        <div className="muted" style={{ fontSize: 11 }}>{eq.category}</div>
                      </div>
                      <select
                        className="select-field"
                        style={{ width: 120, padding: '6px 8px', fontSize: 12 }}
                        value={lvl}
                        onChange={(e) =>
                          handleSetStock(eq.id, Number(e.target.value) as EquipmentStockLevel)
                        }
                      >
                        {([0, 1, 2, 3] as EquipmentStockLevel[]).map((k) => (
                          <option key={k} value={k}>
                            {STOCK_LABELS[k]}
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* 2. Appearance: Character Skins & Racing Themes */}
        {section === 'appearance' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <div className="section-title" style={{ marginBottom: 8 }}>
                角色皮膚庫（共 {characters.length} 套）
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                {characters.map((char) => {
                  const active = settings.character_id === char.id;
                  return (
                    <button
                      key={char.id}
                      className="card-elevated"
                      onClick={() => onUpdateSettings({ character_id: char.id })}
                      style={{
                        textAlign: 'left',
                        borderColor: active ? theme.accent_primary : 'var(--border-subtle)',
                        background: active
                          ? 'color-mix(in srgb, var(--accent-primary) 14%, var(--bg-elevated))'
                          : 'var(--bg-elevated)',
                      }}
                    >
                      <div style={{ fontWeight: 900, fontSize: 14 }}>{char.name}</div>
                      <div className="muted" style={{ fontSize: 10, marginTop: 2 }}>
                        {char.english_name}
                      </div>
                      <div className="muted" style={{ fontSize: 10, marginTop: 4 }}>
                        {char.tagline}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="section-title" style={{ marginBottom: 8 }}>
                跑車競速配色主題（4 組色票）
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                {THEMES.map((t) => {
                  const active = settings.theme_id === t.id;
                  return (
                    <button
                      key={t.id}
                      className="card-elevated"
                      onClick={() => onUpdateSettings({ theme_id: t.id })}
                      style={{
                        textAlign: 'left',
                        borderColor: active ? t.accent_primary : 'var(--border-subtle)',
                        background: t.bg_surface,
                        color: t.text_primary,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <strong style={{ fontSize: 13 }}>{t.name}</strong>
                        <span
                          style={{
                            width: 16,
                            height: 16,
                            borderRadius: 99,
                            background: t.accent_primary,
                            display: 'inline-block',
                          }}
                        />
                      </div>
                      <div style={{ fontSize: 11, color: t.text_secondary, marginTop: 3 }}>
                        {t.tagline}
                      </div>
                      <div style={{ display: 'flex', gap: 4, marginTop: 8 }}>
                        {[
                          t.bg_primary,
                          t.bg_elevated,
                          t.accent_primary,
                          t.accent_secondary,
                          t.muscle_gradient.full_100,
                        ].map((hex, i) => (
                          <span
                            key={i}
                            style={{
                              flex: 1,
                              height: 6,
                              borderRadius: 4,
                              background: hex,
                              border: '1px solid rgba(255,255,255,0.12)',
                            }}
                          />
                        ))}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* 3. Basic Parameters (Theme-styled Left/Right +/- Steppers) */}
        {section === 'params' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="card-elevated">
              <div style={{ fontWeight: 800, fontSize: 13 }}>個人體重（kg）</div>
              <div className="muted" style={{ marginBottom: 8 }}>
                用於計算引體向上、雙槓撐體、伏地挺身等自重動作有效訓練量
              </div>
              <div className="param-stepper">
                <button
                  type="button"
                  className="param-step-btn"
                  aria-label="減少體重 0.5 kg"
                  onClick={() =>
                    onUpdateSettings({
                      bodyweight_kg: Math.max(30, roundHalf(settings.bodyweight_kg - 0.5)),
                    })
                  }
                >
                  <Minus size={16} />
                </button>
                <input
                  type="number"
                  step="0.5"
                  min="30"
                  max="200"
                  className="param-step-input"
                  value={settings.bodyweight_kg}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    onUpdateSettings({
                      bodyweight_kg: Number.isFinite(v) ? Math.max(30, Math.min(200, v)) : 70,
                    });
                  }}
                />
                <button
                  type="button"
                  className="param-step-btn"
                  aria-label="增加體重 0.5 kg"
                  onClick={() =>
                    onUpdateSettings({
                      bodyweight_kg: Math.min(200, roundHalf(settings.bodyweight_kg + 0.5)),
                    })
                  }
                >
                  <Plus size={16} />
                </button>
              </div>
            </div>

            <div className="card-elevated">
              <div style={{ fontWeight: 800, fontSize: 13 }}>預設空槓重量（kg）</div>
              <div className="muted" style={{ marginBottom: 8 }}>
                標準奧槓為 20 kg、女用槓／史密斯常為 15 kg
              </div>
              <div className="param-stepper">
                <button
                  type="button"
                  className="param-step-btn"
                  aria-label="減少空槓重 2.5 kg"
                  onClick={() =>
                    onUpdateSettings({
                      barbell_weight_kg: Math.max(0, roundHalf(settings.barbell_weight_kg - 2.5)),
                    })
                  }
                >
                  <Minus size={16} />
                </button>
                <input
                  type="number"
                  step="2.5"
                  min="0"
                  max="50"
                  className="param-step-input"
                  value={settings.barbell_weight_kg}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    onUpdateSettings({
                      barbell_weight_kg: Number.isFinite(v) ? Math.max(0, Math.min(50, v)) : 20,
                    });
                  }}
                />
                <button
                  type="button"
                  className="param-step-btn"
                  aria-label="增加空槓重 2.5 kg"
                  onClick={() =>
                    onUpdateSettings({
                      barbell_weight_kg: Math.min(50, roundHalf(settings.barbell_weight_kg + 2.5)),
                    })
                  }
                >
                  <Plus size={16} />
                </button>
              </div>
            </div>

            <div className="card-elevated">
              <div style={{ fontWeight: 800, fontSize: 13, marginBottom: 6 }}>
                可用槓片規格（kg，供配重計算器拆解）
              </div>
              <div className="chip-row">
                {PLATE_OPTIONS.map((p) => (
                  <button
                    key={p}
                    className={`chip ${settings.available_plates_kg.includes(p) ? 'active' : ''}`}
                    onClick={() => togglePlateSpec(p)}
                  >
                    {p} kg
                  </button>
                ))}
              </div>
            </div>

            <label
              className="card-elevated"
              style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer' }}
            >
              <div>
                <div style={{ fontWeight: 800, fontSize: 13 }}>勾選完成組數自動重置休息計時</div>
                <div className="muted">勾選打勾框即自動歸零開始正數計時</div>
              </div>
              <input
                type="checkbox"
                checked={settings.auto_start_rest_timer}
                onChange={(e) => onUpdateSettings({ auto_start_rest_timer: e.target.checked })}
                style={{ width: 20, height: 20, accentColor: theme.accent_primary }}
              />
            </label>
          </div>
        )}

        {/* 4. Offline JSON Backup & Sample Data */}
        {section === 'backup' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="muted">
              所有紀錄、場地設定與個人偏好皆 100% 離線儲存於本機 IndexedDB / LocalStorage。建議定期匯出 JSON 備份以防瀏覽器清理快取。
            </div>

            <button className="btn btn-primary btn-full" onClick={onExportJson}>
              <Download size={16} /> 一鍵匯出 JSON 備份檔
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              style={{ display: 'none' }}
              onChange={handleFileImport}
            />
            <button
              className="btn btn-secondary btn-full"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={16} /> 從 JSON 備份檔還原資料
            </button>

            <hr style={{ border: 'none', borderTop: '1px solid var(--border-subtle)', margin: '4px 0' }} />

            <button className="btn btn-secondary btn-full" onClick={onLoadSampleData}>
              <Sparkles size={16} color={theme.accent_primary} /> 載入範例訓練紀錄（3 筆示範）
            </button>

            <button className="btn btn-danger btn-full" onClick={onResetAllData}>
              <Trash2 size={16} /> 清除所有本機紀錄與重置設定
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
