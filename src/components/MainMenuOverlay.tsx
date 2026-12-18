import React, { useState } from 'react';
import {
  BIOME_LABELS,
  GRAPHICS_PRESET_DEFAULTS,
  WORLDS_VERSION,
} from '../data/worldCatalog';
import {
  generateApkSourceBundleZip,
  getInstalledPatchMeta,
  installOfflineZipUpdate,
} from '../engine/OfflineUpdater';
import {
  GraphicsPreset,
  GraphicsSettings,
  SaveSlotSummary,
} from '../types/game';

interface Props {
  saves: SaveSlotSummary[];
  settings: GraphicsSettings;
  onUpdateSettings: (next: GraphicsSettings) => void;
  onContinue: (slotId: string) => void;
  onNewWorld: () => void;
  onDeleteSave: (slotId: string) => void;
  onOpenAdmin: () => void;
}

export const MainMenuOverlay: React.FC<Props> = ({
  saves,
  settings,
  onUpdateSettings,
  onContinue,
  onNewWorld,
  onDeleteSave,
  onOpenAdmin,
}) => {
  const [panel, setPanel] = useState<'main' | 'load' | 'settings' | 'updates'>('main');
  const [zipStatus, setZipStatus] = useState<string>('Ready for offline ZIP patch or APK workflow export.');
  const [zipProgress, setZipProgress] = useState<number>(0);
  const [patchMeta, setPatchMeta] = useState(() => getInstalledPatchMeta());

  const latestSave = saves[0] || null;

  const handleZipSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const res = await installOfflineZipUpdate(file, (pct, msg) => {
      setZipProgress(pct);
      setZipStatus(msg);
    });
    setZipStatus(res.message);
    if (res.meta) setPatchMeta(res.meta);
  };

  const handleExportApkBundle = async () => {
    const blob = await generateApkSourceBundleZip();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `NightFall-Worlds-v${WORLDS_VERSION}-APK-Workflow.zip`;
    a.click();
    URL.revokeObjectURL(url);
    setZipStatus('Exported APK workflow & manifest ZIP.');
  };

  return (
    <div className="fixed inset-0 z-20 flex items-center justify-start p-6 sm:p-12 pointer-events-none">
      {/* Transparent editorial menu panel over live 3D background */}
      <div className="w-full max-w-md rounded-xl border border-slate-700/60 bg-[#090d16]/78 p-6 shadow-2xl pointer-events-auto">
        <div className="mb-6">
          <p className="text-xs font-medium tracking-widest text-amber-400/90 uppercase">
            Independent Open-World Survival RPG
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-wide text-slate-100 mt-1">
            NightFall: Worlds
          </h1>
          <p className="mt-1.5 text-xs text-slate-400">
            Version {patchMeta?.version || WORLDS_VERSION} · Offline Ready · Independent Save System
          </p>
        </div>

        {panel === 'main' && (
          <div className="space-y-2.5">
            {latestSave && (
              <button
                onClick={() => onContinue(latestSave.slotId)}
                className="w-full rounded-lg bg-amber-600 hover:bg-amber-500 px-4 py-3 text-left transition flex items-center justify-between"
              >
                <div>
                  <div className="text-sm font-bold text-slate-950">Continue Game</div>
                  <div className="text-xs text-slate-900/80">
                    {latestSave.characterName} · Day {latestSave.day} · {BIOME_LABELS[latestSave.biome]}
                  </div>
                </div>
                <span className="text-xs font-bold text-slate-950">Resume</span>
              </button>
            )}

            <button
              onClick={onNewWorld}
              className="w-full rounded-lg border border-slate-700/80 bg-slate-900/75 hover:bg-slate-800/85 px-4 py-3 text-left text-sm font-semibold text-slate-100 transition"
            >
              New World
            </button>

            <button
              onClick={() => setPanel('load')}
              className="w-full rounded-lg border border-slate-700/80 bg-slate-900/75 hover:bg-slate-800/85 px-4 py-3 text-left text-sm font-semibold text-slate-100 transition flex items-center justify-between"
            >
              <span>Load Save</span>
              <span className="font-mono-tabular text-xs text-slate-400">{saves.length} slots</span>
            </button>

            <button
              onClick={() => setPanel('settings')}
              className="w-full rounded-lg border border-slate-700/80 bg-slate-900/75 hover:bg-slate-800/85 px-4 py-3 text-left text-sm font-semibold text-slate-100 transition"
            >
              Settings
            </button>

            <div className="grid grid-cols-2 gap-2.5 pt-2">
              <button
                onClick={() => setPanel('updates')}
                className="rounded-lg border border-slate-700/70 bg-slate-900/60 hover:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-300"
              >
                ZIP Updates
              </button>
              <button
                onClick={onOpenAdmin}
                className="rounded-lg border border-slate-700/70 bg-slate-900/60 hover:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-300"
              >
                Admin & Diagnostics
              </button>
            </div>
          </div>
        )}

        {panel === 'load' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-200">Saved Worlds</h2>
              <button
                onClick={() => setPanel('main')}
                className="text-xs text-amber-400 hover:underline"
              >
                Back
              </button>
            </div>

            {saves.length === 0 ? (
              <p className="rounded-lg border border-slate-800 bg-slate-900/70 p-4 text-xs text-slate-400">
                No NightFall: Worlds saves found yet. Start a New World to create your survivor.
              </p>
            ) : (
              <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
                {saves.map((s) => (
                  <div
                    key={s.slotId}
                    className="flex items-center gap-3 rounded-lg border border-slate-800 bg-slate-900/80 p-2.5"
                  >
                    {s.thumbnailDataUrl ? (
                      <img
                        src={s.thumbnailDataUrl}
                        alt={s.characterName}
                        className="h-12 w-16 rounded object-cover border border-slate-700 shrink-0"
                      />
                    ) : (
                      <div className="h-12 w-16 rounded bg-slate-800 flex items-center justify-center text-[10px] text-slate-500 shrink-0">
                        3D View
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-slate-100 truncate">
                        {s.characterName} {s.corrupted ? '(Recoverable)' : ''}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">
                        Day {s.day} · {s.genre} · HP {s.hp}%
                      </div>
                    </div>
                    <div className="flex flex-col gap-1 shrink-0">
                      <button
                        onClick={() => onContinue(s.slotId)}
                        className="rounded bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-slate-950 hover:bg-amber-500"
                      >
                        Load
                      </button>
                      <button
                        onClick={() => onDeleteSave(s.slotId)}
                        className="rounded border border-slate-700 px-2.5 py-0.5 text-[10px] text-slate-400 hover:text-rose-400"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {panel === 'settings' && (
          <div className="space-y-3 max-h-[65vh] overflow-y-auto pr-1">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-200">Graphics & Performance</h2>
              <button
                onClick={() => setPanel('main')}
                className="text-xs text-amber-400 hover:underline"
              >
                Back
              </button>
            </div>

            <div>
              <span className="block text-xs text-slate-400 mb-1.5">Graphics Preset</span>
              <div className="grid grid-cols-4 gap-1.5">
                {(['low', 'medium', 'high', 'ultra'] as GraphicsPreset[]).map((p) => (
                  <button
                    key={p}
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        ...GRAPHICS_PRESET_DEFAULTS[p],
                      })
                    }
                    className={`rounded py-1.5 text-xs font-semibold capitalize border ${
                      settings.preset === p
                        ? 'border-amber-500 bg-amber-500/20 text-amber-200'
                        : 'border-slate-700 bg-slate-900 text-slate-300'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="block">
                <span className="block text-xs text-slate-400 mb-1">Textures</span>
                <select
                  value={settings.textureQuality}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      textureQuality: e.target.value as GraphicsSettings['textureQuality'],
                    })
                  }
                  className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-slate-200"
                >
                  <option value="low">Low (128px)</option>
                  <option value="medium">Medium (256px)</option>
                  <option value="high">High (512px)</option>
                </select>
              </label>

              <label className="block">
                <span className="block text-xs text-slate-400 mb-1">Shadows</span>
                <select
                  value={settings.shadowQuality}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      shadowQuality: e.target.value as GraphicsSettings['shadowQuality'],
                    })
                  }
                  className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-slate-200"
                >
                  <option value="off">Off</option>
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
              </label>
            </div>

            <label className="block">
              <div className="flex justify-between text-xs text-slate-400 mb-1">
                <span>Render Distance</span>
                <span className="font-mono-tabular">{settings.renderDistance}m</span>
              </div>
              <input
                type="range"
                min={65}
                max={220}
                step={5}
                value={settings.renderDistance}
                onChange={(e) =>
                  onUpdateSettings({ ...settings, renderDistance: Number(e.target.value) })
                }
                className="w-full accent-amber-500"
              />
            </label>

            <div>
              <span className="block text-xs text-slate-400 mb-1.5">FPS Target</span>
              <div className="grid grid-cols-3 gap-1.5">
                {([30, 60, 'adaptive'] as const).map((fps) => (
                  <button
                    key={String(fps)}
                    onClick={() => onUpdateSettings({ ...settings, fpsTarget: fps })}
                    className={`rounded py-1.5 text-xs font-semibold border ${
                      settings.fpsTarget === fps
                        ? 'border-amber-500 bg-amber-500/20 text-amber-200'
                        : 'border-slate-700 bg-slate-900 text-slate-300'
                    }`}
                  >
                    {fps === 'adaptive' ? 'Adaptive' : `${fps} FPS`}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-center justify-between text-xs text-slate-300 pt-1">
              <span>Adaptive Mobile Resolution & LOD</span>
              <input
                type="checkbox"
                checked={settings.adaptiveRendering}
                onChange={(e) =>
                  onUpdateSettings({ ...settings, adaptiveRendering: e.target.checked })
                }
                className="accent-amber-500 h-4 w-4"
              />
            </label>
          </div>
        )}

        {panel === 'updates' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-200">Offline ZIP Updater</h2>
              <button
                onClick={() => setPanel('main')}
                className="text-xs text-amber-400 hover:underline"
              >
                Back
              </button>
            </div>
            <p className="text-xs text-slate-400">
              Install NightFall: Worlds ZIP patches directly from local storage without internet or mandatory GitHub downloads. Existing saves are preserved.
            </p>
            <label className="block w-full cursor-pointer rounded-lg border border-dashed border-amber-500/60 bg-slate-900/70 p-3 text-center text-xs font-semibold text-amber-300 hover:bg-slate-800">
              Select Local Update ZIP
              <input type="file" accept=".zip" onChange={handleZipSelect} className="hidden" />
            </label>
            {zipProgress > 0 && (
              <div className="h-1.5 w-full rounded bg-slate-800 overflow-hidden">
                <div className="h-full bg-amber-500 transition-all" style={{ width: `${zipProgress}%` }} />
              </div>
            )}
            <div className="rounded border border-slate-800 bg-slate-950/70 p-2.5 text-[11px] text-slate-300">
              {zipStatus}
            </div>
            <button
              onClick={handleExportApkBundle}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 py-2 text-xs font-semibold text-slate-200"
            >
              Download APK GitHub Workflow & Manifest ZIP
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
