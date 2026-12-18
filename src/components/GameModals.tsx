import React, { useEffect, useRef, useState } from 'react';
import {
  BIOME_LABELS,
  FACTIONS,
  ITEM_CATALOG,
} from '../data/worldCatalog';
import { diagnostics } from '../engine/DiagnosticsLogger';
import { NpcDialogueChoice, NpcDialogueScene } from '../engine/GameSimulation';
import {
  BiomeId,
  DiagnosticLogEntry,
  ItemCategory,
  NightFallWorldState,
  SkillId,
  WeatherType,
} from '../types/game';
import { ActiveDrawer } from './GameHud';

interface Props {
  drawer: ActiveDrawer;
  state: NightFallWorldState;
  dialogueScene: NpcDialogueScene | null;
  onClose: () => void;
  onUseItem: (id: string) => void;
  onDialogueChoice: (npcId: string, choice: NpcDialogueChoice) => string;
  onSpawnAdminItem: (id: string) => void;
  onTeleportBiome: (biome: BiomeId) => void;
  onAdvanceTime: (hours: number) => void;
  onSetWeather: (w: WeatherType) => void;
  onHealAll: () => void;
  onResetStory: () => void;
  onFullReset: () => void;
}

export const GameModals: React.FC<Props> = ({
  drawer,
  state,
  dialogueScene,
  onClose,
  onUseItem,
  onDialogueChoice,
  onSpawnAdminItem,
  onTeleportBiome,
  onAdvanceTime,
  onSetWeather,
  onHealAll,
  onResetStory,
  onFullReset,
}) => {
  const [invFilter, setInvFilter] = useState<'all' | ItemCategory>('all');
  const [diagFilter, setDiagFilter] = useState<'all' | DiagnosticLogEntry['category']>('all');
  const [copiedLogs, setCopiedLogs] = useState(false);
  const [dialogueReply, setDialogueReply] = useState<string | null>(null);
  const [, setTick] = useState(0);
  const mapCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    setDialogueReply(null);
  }, [dialogueScene?.npc.id]);

  useEffect(() => {
    if (drawer !== 'admin') return;
    return diagnostics.subscribe(() => setTick((x) => x + 1));
  }, [drawer]);

  // Draw Fog-of-War World Map (No abandoned-car markers!)
  useEffect(() => {
    if (drawer !== 'map' || !mapCanvasRef.current) return;
    const canvas = mapCanvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = '#06080e';
    ctx.fillRect(0, 0, w, h);

    const toScreen = (wx: number, wz: number) => ({
      sx: ((wx + 240) / 480) * w,
      sy: ((wz + 240) / 480) * h,
    });

    // Explored tiles reveal biome terrain beneath fog of war
    for (const key of Object.keys(state.exploredTiles)) {
      const [tx, tz] = key.split(',').map(Number);
      const wx = tx * 12;
      const wz = tz * 12;
      const { sx, sy } = toScreen(wx, wz);
      const r = (20 / 480) * w;
      ctx.fillStyle =
        wx > 110 && wz < -60
          ? '#263122'
          : wz > 95
          ? '#4a3824'
          : wx < -85
          ? '#1b2e21'
          : wx > 65
          ? '#272f3b'
          : '#253525';
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Buildings discovered or explored
    for (const b of state.buildings) {
      const anyExplored = b.rooms.some((r) => r.explored) || Math.hypot(b.x - state.player.x, b.z - state.player.z) < 75;
      if (!anyExplored) continue;
      const { sx, sy } = toScreen(b.x, b.z);
      ctx.fillStyle = b.secured ? '#38bdf8' : '#cbd5e1';
      ctx.fillRect(sx - 4, sy - 4, 8, 8);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '10px sans-serif';
      ctx.fillText(b.name.split(' ')[0], sx + 6, sy + 3);
    }

    // Discovered NPCs
    for (const n of state.npcs) {
      if (!n.discovered) continue;
      const { sx, sy } = toScreen(n.x, n.z);
      ctx.fillStyle = '#34d399';
      ctx.beginPath();
      ctx.arc(sx, sy, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Active Quest Target Markers
    for (const q of state.quests) {
      if (q.completed || q.failed || q.targetX === undefined || q.targetZ === undefined) continue;
      const { sx, sy } = toScreen(q.targetX, q.targetZ);
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(sx, sy, 7, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Player Marker
    const { sx: px, sy: py } = toScreen(state.player.x, state.player.z);
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.arc(px, py, 5.5, 0, Math.PI * 2);
    ctx.fill();
  }, [drawer, state]);

  if (!drawer) return null;

  const telemetry = diagnostics.getTelemetry();
  const logs = diagnostics.getLogs().filter((l) => diagFilter === 'all' || l.category === diagFilter);

  const handleCopyAllLogs = async () => {
    try {
      await navigator.clipboard.writeText(diagnostics.formatAllLogsText());
      setCopiedLogs(true);
      setTimeout(() => setCopiedLogs(false), 2000);
    } catch {
      // Clipboard fallback
    }
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#06080e]/85 p-4">
      <div className="w-full max-w-4xl max-h-[88vh] flex flex-col rounded-xl border border-slate-700/80 bg-[#0d121c] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5 shrink-0">
          <h2 className="font-display text-lg font-bold tracking-wide text-slate-100 capitalize">
            {drawer === 'dialogue' && dialogueScene
              ? `${dialogueScene.npc.name} · ${dialogueScene.npc.role}`
              : drawer === 'admin'
              ? 'Admin Console & Live Diagnostics'
              : drawer === 'skills'
              ? '7-Specialization Skill Tree & Society'
              : drawer === 'map'
              ? 'World Map (Fog of War)'
              : drawer}
          </h2>
          <button
            onClick={onClose}
            className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-800"
          >
            Close (Esc)
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          {drawer === 'map' && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              <div className="md:col-span-7">
                <canvas
                  ref={mapCanvasRef}
                  width={460}
                  height={420}
                  className="w-full rounded-lg border border-slate-800 bg-[#06080e]"
                />
                <p className="mt-2 text-xs text-slate-400">
                  Unexplored sectors remain veiled in fog of war until traversed. Explored building rooms and safe zones persist across saves.
                </p>
              </div>
              <div className="md:col-span-5 space-y-2">
                <h3 className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
                  Seamless Region Travel (Unlocked Zones)
                </h3>
                {(['suburbs', 'city', 'forest', 'desert', 'military', 'medieval'] as BiomeId[]).map((bId) => {
                  const visible = bId !== 'medieval' || state.genre === 'medieval';
                  if (!visible) return null;
                  return (
                    <button
                      key={bId}
                      onClick={() => {
                        onTeleportBiome(bId);
                        onClose();
                      }}
                      className="w-full rounded-lg border border-slate-800 bg-slate-900/80 hover:border-amber-500/60 px-3 py-2 text-left flex items-center justify-between text-xs"
                    >
                      <span className="font-semibold text-slate-100">{BIOME_LABELS[bId]}</span>
                      <span className="text-amber-400">Travel</span>
                    </button>
                  );
                })}
                <div className="pt-2 border-t border-slate-800 text-xs text-slate-400 space-y-1">
                  <div>Tiles Explored: {Object.keys(state.exploredTiles).length}</div>
                  <div>Secured Buildings: {state.buildings.filter((b) => b.secured).length}</div>
                  <div>Daily Zombie Respawns: {state.time.respawnsToday} / 10</div>
                </div>
              </div>
            </div>
          )}

          {drawer === 'inventory' && (
            <div className="space-y-4">
              {state.survival.injuries.length > 0 && (
                <div className="rounded-lg border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200">
                  <strong>Active Injuries:</strong>{' '}
                  {state.survival.injuries
                    .map((i) => `${i.part} ${i.type} (${i.bandaged ? 'bandaged' : 'bleeding'}, ${i.splinted ? 'splinted' : 'needs splint'})`)
                    .join(' · ')}
                </div>
              )}

              <div className="flex flex-wrap gap-1.5">
                {(['all', 'weapon', 'ranged', 'armor', 'medical', 'food', 'resource', 'legendary', 'spell'] as const).map((cat) => (
                  <button
                    key={cat}
                    onClick={() => setInvFilter(cat)}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold capitalize border ${
                      invFilter === cat
                        ? 'border-amber-500 bg-amber-500/20 text-amber-200'
                        : 'border-slate-800 bg-slate-900 text-slate-400'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {state.inventory
                  .filter((it) => invFilter === 'all' || it.category === invFilter)
                  .map((item) => (
                    <div
                      key={item.id}
                      className="rounded-lg border border-slate-800 bg-slate-900/80 p-3 flex flex-col justify-between gap-2"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span
                              style={{ borderColor: item.cardAccent }}
                              className="h-9 w-9 rounded-lg border bg-slate-950 flex items-center justify-center text-lg shrink-0"
                            >
                              {item.glyph}
                            </span>
                            <div>
                              <div className="text-xs font-bold text-slate-100">{item.name}</div>
                              <div className="text-[11px] text-slate-400 capitalize">
                                {item.rarity} · {item.category} · x{item.qty}
                              </div>
                            </div>
                          </div>
                          {item.equipped && (
                            <span className="text-[10px] font-bold text-amber-400">EQUIPPED</span>
                          )}
                        </div>
                        <p className="mt-2 text-[11px] text-slate-400 leading-relaxed">{item.description}</p>
                        {item.durability !== undefined && item.maxDurability && (
                          <div className="mt-2">
                            <div className="flex justify-between text-[10px] text-slate-400 font-mono-tabular">
                              <span>Durability</span>
                              <span>
                                {item.durability}/{item.maxDurability}
                              </span>
                            </div>
                            <div className="h-1 w-full bg-slate-800 rounded mt-0.5">
                              <div
                                className="h-full bg-emerald-500 rounded"
                                style={{ width: `${(item.durability / item.maxDurability) * 100}%` }}
                              />
                            </div>
                          </div>
                        )}
                      </div>

                      <button
                        onClick={() => onUseItem(item.id)}
                        className="w-full rounded bg-slate-800 hover:bg-amber-600 hover:text-slate-950 py-1.5 text-xs font-semibold text-slate-200 transition"
                      >
                        {item.category === 'weapon' ||
                        item.category === 'ranged' ||
                        item.category === 'armor' ||
                        item.category === 'legendary' ||
                        item.category === 'spell'
                          ? item.equipped
                            ? 'Equipped'
                            : 'Equip / Attune'
                          : 'Use Item'}
                      </button>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {drawer === 'skills' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(Object.keys(state.skills) as SkillId[]).map((k) => {
                  const sk = state.skills[k];
                  return (
                    <div key={sk.id} className="rounded-lg border border-slate-800 bg-slate-900/75 p-3">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-bold text-slate-100">{sk.name}</span>
                        <span className="font-mono-tabular text-xs font-bold text-amber-400">
                          Lv {sk.level}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-400">{sk.description}</p>
                      <div className="mt-2 h-1.5 w-full rounded bg-slate-800 overflow-hidden">
                        <div
                          className="h-full bg-amber-500"
                          style={{ width: `${Math.min(100, (sk.xp / sk.nextXp) * 100)}%` }}
                        />
                      </div>
                      <div className="mt-1 text-[10px] font-mono-tabular text-slate-400">
                        XP {sk.xp} / {sk.nextXp} {sk.perksUnlocked.length ? `· ${sk.perksUnlocked.join(', ')}` : ''}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-800">
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300 mb-2">
                    Economy & Law Enforcement
                  </h3>
                  <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3 text-xs space-y-1.5 text-slate-300">
                    <div>Coins: {state.economy.coins}</div>
                    <div>Crime / Law Bounty Heat: {state.economy.bountyHeat}/100</div>
                    <div>Owned Outposts: {state.economy.ownedBusinesses.length}</div>
                  </div>
                </div>
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300 mb-2">
                    Faction Standing
                  </h3>
                  <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3 text-xs space-y-1 text-slate-300">
                    {Object.entries(state.economy.factionRep).map(([fid, rep]) => (
                      <div key={fid} className="flex justify-between">
                        <span>{FACTIONS[fid as keyof typeof FACTIONS].name}</span>
                        <span className="font-mono-tabular text-amber-300">{rep}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {drawer === 'missions' && (
            <div className="space-y-3">
              {state.quests.map((q) => (
                <div
                  key={q.id}
                  className="rounded-lg border border-slate-800 bg-slate-900/80 p-3.5 flex flex-col gap-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-slate-100">{q.title}</span>
                    <span
                      className={`text-xs font-semibold ${
                        q.completed ? 'text-emerald-400' : q.failed ? 'text-rose-400' : 'text-amber-400'
                      }`}
                    >
                      {q.completed ? 'Completed' : q.failed ? 'Failed' : `${q.kind.toUpperCase()} · Active`}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300">{q.description}</p>
                  <p className="text-xs text-slate-400">Objective: {q.objective}</p>
                  <p className="text-[11px] font-mono-tabular text-slate-400">
                    Reward: {q.rewardCoins} coins {q.timeLimitDay ? `· Deadline: Day ${q.timeLimitDay}` : ''}
                  </p>
                </div>
              ))}
            </div>
          )}

          {drawer === 'dialogue' && dialogueScene && (
            <div className="space-y-4">
              <div className="rounded-lg border border-slate-800 bg-slate-900/85 p-4 space-y-2">
                <div className="text-xs text-amber-300">{dialogueScene.contextLine}</div>
                <p className="text-sm text-slate-100 leading-relaxed">{dialogueScene.greeting}</p>
                <div className="flex gap-4 pt-1 text-xs font-mono-tabular text-slate-400">
                  <span>Trust: {dialogueScene.npc.trust}</span>
                  <span>Friendship: {dialogueScene.npc.friendship}</span>
                  <span>Romance: {dialogueScene.npc.romance}</span>
                </div>
              </div>

              {dialogueReply && (
                <div className="rounded-lg border border-amber-500/40 bg-amber-950/30 p-3.5 text-sm text-amber-100">
                  {dialogueReply}
                </div>
              )}

              <div className="space-y-2">
                {dialogueScene.choices.map((ch) => (
                  <button
                    key={ch.id}
                    onClick={() => setDialogueReply(onDialogueChoice(dialogueScene.npc.id, ch))}
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 hover:border-amber-500 hover:bg-slate-800 px-4 py-3 text-left text-xs font-semibold text-slate-100 transition flex items-center justify-between gap-2"
                  >
                    <span>{ch.label}</span>
                    {ch.skillCheck && (
                      <span className="font-mono-tabular text-[11px] text-amber-400 shrink-0">
                        {ch.skillCheck.skill} DC {ch.skillCheck.dc}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}

          {drawer === 'admin' && (
            <div className="space-y-5">
              {/* Live Telemetry Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                <div className="rounded-lg border border-slate-800 bg-slate-900/80 p-3">
                  <div className="text-slate-400">Live Frame Rate</div>
                  <div className="font-mono-tabular text-base font-bold text-emerald-400">
                    {telemetry.fps} FPS ({telemetry.frameTimeMs.toFixed(1)}ms)
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-900/80 p-3">
                  <div className="text-slate-400">RAM Heap</div>
                  <div className="font-mono-tabular text-base font-bold text-sky-400">
                    {telemetry.ramUsedMb !== null ? `${telemetry.ramUsedMb} / ${telemetry.ramLimitMb} MB` : 'Browser Protected'}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-900/80 p-3">
                  <div className="text-slate-400">CPU ({telemetry.cpuCores} cores)</div>
                  <div className="font-mono-tabular text-base font-bold text-amber-400">
                    ~{telemetry.cpuLoadEstimatePct}% load
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-900/80 p-3">
                  <div className="text-slate-400">GPU & Draw Calls</div>
                  <div className="font-mono-tabular text-xs font-semibold text-slate-200 truncate">
                    {telemetry.gpuRenderer}
                  </div>
                  <div className="font-mono-tabular text-[11px] text-slate-400">
                    Calls: {telemetry.drawCalls} · Tris: {telemetry.triangles}
                  </div>
                </div>
              </div>

              {/* Testing Controls & Resets */}
              <div className="rounded-lg border border-slate-800 bg-slate-900/75 p-3.5 space-y-3">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                  World Testing & Reset Controls
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={onHealAll}
                    className="rounded bg-emerald-700 hover:bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    Restore Full Health & Needs
                  </button>
                  <button
                    onClick={() => onAdvanceTime(4)}
                    className="rounded bg-slate-800 hover:bg-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-200"
                  >
                    Advance +4 Hours
                  </button>
                  {(['clear', 'rain', 'fog', 'storm', 'snow'] as WeatherType[]).map((w) => (
                    <button
                      key={w}
                      onClick={() => onSetWeather(w)}
                      className="rounded border border-slate-700 bg-slate-900 hover:bg-slate-800 px-2.5 py-1.5 text-xs capitalize text-slate-300"
                    >
                      {w}
                    </button>
                  ))}
                  <button
                    onClick={onResetStory}
                    className="rounded border border-amber-600/60 bg-amber-950/50 hover:bg-amber-900/60 px-3 py-1.5 text-xs font-semibold text-amber-200"
                  >
                    Story Reset
                  </button>
                  <button
                    onClick={onFullReset}
                    className="rounded border border-rose-600/60 bg-rose-950/60 hover:bg-rose-900/70 px-3 py-1.5 text-xs font-semibold text-rose-200"
                  >
                    Full Game Reset
                  </button>
                </div>
              </div>

              {/* Complete Admin Item Spawning Catalog (including Legendaries & Spells) */}
              <div className="rounded-lg border border-slate-800 bg-slate-900/75 p-3.5 space-y-2.5">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                  Admin Item Spawning Catalog ({ITEM_CATALOG.length} items)
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 max-h-44 overflow-y-auto pr-1">
                  {ITEM_CATALOG.map((it) => (
                    <button
                      key={it.id}
                      onClick={() => onSpawnAdminItem(it.id)}
                      className="rounded border border-slate-800 bg-slate-950/80 hover:border-amber-500 px-2.5 py-1.5 text-left text-[11px] text-slate-200 truncate"
                    >
                      {it.glyph} {it.name}
                    </button>
                  ))}
                </div>
              </div>

              {/* Combined Diagnostic Log with Single Copy All Logs Button */}
              <div className="rounded-lg border border-slate-800 bg-slate-900/75 p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    {(['all', 'startup', 'graphics', 'update', 'performance', 'crash', 'gameplay'] as const).map((c) => (
                      <button
                        key={c}
                        onClick={() => setDiagFilter(c)}
                        className={`rounded px-2.5 py-1 text-[11px] font-semibold capitalize border ${
                          diagFilter === c
                            ? 'border-amber-500 bg-amber-500/20 text-amber-200'
                            : 'border-slate-800 bg-slate-950 text-slate-400'
                        }`}
                      >
                        {c}
                      </button>
                    ))}
                  </div>
                  <button
                    onClick={handleCopyAllLogs}
                    className="rounded-lg bg-amber-600 hover:bg-amber-500 px-3.5 py-1.5 text-xs font-bold text-slate-950"
                  >
                    {copiedLogs ? 'Copied All Logs!' : 'Copy All Logs'}
                  </button>
                </div>

                <div className="max-h-48 overflow-y-auto rounded bg-[#06080d] border border-slate-800 p-2.5 font-mono-tabular text-[11px] space-y-1">
                  {logs.map((entry) => (
                    <div
                      key={entry.id}
                      className={
                        entry.level === 'error'
                          ? 'text-rose-400'
                          : entry.level === 'warn'
                          ? 'text-amber-300'
                          : 'text-slate-300'
                      }
                    >
                      [{entry.category.toUpperCase()}] {entry.message}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
