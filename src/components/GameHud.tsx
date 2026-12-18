import React, { useState } from 'react';
import { BIOME_LABELS, getBiomeAt } from '../data/worldCatalog';
import { HudNotification } from '../engine/GameSimulation';
import { NightFallWorldState } from '../types/game';

export type ActiveDrawer =
  | null
  | 'map'
  | 'inventory'
  | 'skills'
  | 'missions'
  | 'admin'
  | 'dialogue';

interface Props {
  state: NightFallWorldState;
  notifications: HudNotification[];
  touchPadOpen: boolean;
  onToggleTouchPad: () => void;
  onOpenDrawer: (d: ActiveDrawer) => void;
  onAttack: (spell?: boolean) => void;
  onInteract: () => void;
  onBarricade: () => void;
  onRepairVehicle: () => void;
  onToggleCrouch: () => void;
  onToggleFlashlight: () => void;
  onToggleBinoculars: () => void;
  onLockTarget: () => void;
  onRotateCamera: (delta: number) => void;
  onZoomCamera: (delta: number) => void;
  onManualSave: () => void;
  onReturnToMenu: () => void;
  onVirtualMove: (x: number, y: number, sprint?: boolean) => void;
}

export const GameHud: React.FC<Props> = ({
  state,
  notifications,
  touchPadOpen,
  onToggleTouchPad,
  onOpenDrawer,
  onAttack,
  onInteract,
  onBarricade,
  onRepairVehicle,
  onToggleCrouch,
  onToggleFlashlight,
  onToggleBinoculars,
  onLockTarget,
  onRotateCamera,
  onZoomCamera,
  onManualSave,
  onReturnToMenu,
  onVirtualMove,
}) => {
  const [dockCollapsed, setDockCollapsed] = useState(false);

  const p = state.player;
  const s = state.survival;
  const biome = getBiomeAt(p.x, p.z, state.genre);
  const insideBldg = p.insideBuildingId
    ? state.buildings.find((b) => b.id === p.insideBuildingId)
    : null;
  const activeVeh = p.activeVehicleId
    ? state.vehicles.find((v) => v.id === p.activeVehicleId)
    : null;

  const hours = Math.floor((state.time.inGameSeconds / 3600) % 24);
  const mins = Math.floor((state.time.inGameSeconds % 3600) / 60);
  const timeStr = `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-3 sm:p-4">
      {/* Top Row: Status Strip (Left) + Navigation (Right) */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="pointer-events-auto rounded-xl border border-slate-700/70 bg-[#090c12]/85 px-3.5 py-2.5 shadow-lg max-w-md">
          <div className="flex items-center gap-2 text-xs text-slate-300">
            <span className="font-semibold text-slate-100">{state.character.name}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular">
              Day {state.time.day} {timeStr}
            </span>
            <span aria-hidden="true">·</span>
            <span className="capitalize">{state.time.season}</span>
            <span aria-hidden="true">·</span>
            <span className="capitalize text-amber-300">{state.time.weather}</span>
          </div>

          <div className="mt-1 text-[11px] text-slate-400">
            {insideBldg
              ? `Indoors: ${insideBldg.name} (Outdoor fog cleared)`
              : activeVeh
              ? `Driving ${activeVeh.name} · Fuel ${Math.round(activeVeh.fuel)}/${activeVeh.maxFuel}L · Hull ${Math.round(activeVeh.durability)}%`
              : `${BIOME_LABELS[biome]} · ${Math.round(p.x)}, ${Math.round(p.z)}`}
          </div>

          {/* Compact Survival Bars */}
          <div className="mt-2 grid grid-cols-3 sm:grid-cols-6 gap-2 text-[10px]">
            {[
              { label: 'HP', val: s.hp, max: s.maxHp, bar: 'bg-rose-500' },
              { label: 'Stam', val: s.stamina, max: s.maxStamina, bar: 'bg-emerald-500' },
              { label: 'Mana', val: s.mana, max: s.maxMana, bar: 'bg-sky-500' },
              { label: 'Food', val: s.hunger, max: 100, bar: 'bg-amber-500' },
              { label: 'Water', val: s.thirst, max: 100, bar: 'bg-cyan-400' },
              { label: 'Rest', val: 100 - s.fatigue, max: 100, bar: 'bg-indigo-400' },
            ].map((m) => (
              <div key={m.label}>
                <div className="flex justify-between text-slate-300 font-mono-tabular">
                  <span>{m.label}</span>
                  <span>{Math.round(m.val)}</span>
                </div>
                <div className="mt-0.5 h-1.5 w-full rounded bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full ${m.bar}`}
                    style={{ width: `${Math.max(0, Math.min(100, (m.val / m.max) * 100))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          {p.stance === 'swim' && (
            <div className="mt-1.5 text-[11px] font-mono-tabular text-cyan-300">
              Swimming · Oxygen {Math.round(s.oxygen)}% (Hold C to dive)
            </div>
          )}
          {s.injuries.length > 0 && (
            <div className="mt-1 text-[11px] text-rose-300">
              Active Injuries: {s.injuries.map((i) => `${i.part} ${i.type}`).join(', ')}
            </div>
          )}
        </div>

        {/* Top-Right Compact Utility Buttons */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
          {[
            { label: 'Map', action: () => onOpenDrawer('map') },
            { label: 'Inventory', action: () => onOpenDrawer('inventory') },
            { label: 'Skills', action: () => onOpenDrawer('skills') },
            { label: 'Missions', action: () => onOpenDrawer('missions') },
            { label: 'Save', action: onManualSave },
            { label: 'Admin', action: () => onOpenDrawer('admin') },
            { label: 'Pad', action: onToggleTouchPad },
            { label: 'Menu', action: onReturnToMenu },
          ].map((btn) => (
            <button
              key={btn.label}
              onClick={btn.action}
              className="rounded-lg border border-slate-700/80 bg-[#090c12]/88 hover:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 whitespace-nowrap shrink-0 transition"
            >
              {btn.label}
            </button>
          ))}
        </div>
      </div>

      {/* Transient Event Feed (Top-Right Below Nav, Non-Blocking) */}
      {notifications.length > 0 && (
        <div className="pointer-events-none self-end mt-2 space-y-1 max-w-xs w-full">
          {notifications.slice(0, 3).map((n) => (
            <div
              key={n.id}
              className={`rounded-lg border px-3 py-1.5 text-xs ${
                n.tone === 'combat'
                  ? 'border-rose-500/40 bg-[#1a0d12]/90 text-rose-200'
                  : n.tone === 'loot'
                  ? 'border-amber-500/40 bg-[#19140a]/90 text-amber-200'
                  : n.tone === 'warn'
                  ? 'border-orange-500/40 bg-[#1b120b]/90 text-orange-200'
                  : 'border-slate-700/70 bg-[#090c12]/85 text-slate-200'
              }`}
            >
              {n.text}
            </div>
          ))}
        </div>
      )}

      {/* Optional Mobile Virtual Touch Pad (Moto G Play friendly) */}
      {touchPadOpen && (
        <div className="pointer-events-auto flex items-end justify-between px-2 mb-2">
          <div className="grid grid-cols-3 gap-1 w-32 bg-[#090c12]/80 p-2 rounded-xl border border-slate-700/60">
            <div />
            <button
              onPointerDown={() => onVirtualMove(0, 1, false)}
              onPointerUp={() => onVirtualMove(0, 0, false)}
              onPointerLeave={() => onVirtualMove(0, 0, false)}
              className="h-10 rounded bg-slate-800 text-xs font-bold text-slate-100 active:bg-amber-600"
            >
              W
            </button>
            <button
              onPointerDown={() => onVirtualMove(0, 1, true)}
              onPointerUp={() => onVirtualMove(0, 0, false)}
              onPointerLeave={() => onVirtualMove(0, 0, false)}
              className="h-10 rounded bg-amber-900/70 text-[10px] font-bold text-amber-200 active:bg-amber-600"
            >
              Run
            </button>
            <button
              onPointerDown={() => onVirtualMove(-1, 0, false)}
              onPointerUp={() => onVirtualMove(0, 0, false)}
              onPointerLeave={() => onVirtualMove(0, 0, false)}
              className="h-10 rounded bg-slate-800 text-xs font-bold text-slate-100 active:bg-amber-600"
            >
              A
            </button>
            <button
              onPointerDown={() => onVirtualMove(0, -1, false)}
              onPointerUp={() => onVirtualMove(0, 0, false)}
              onPointerLeave={() => onVirtualMove(0, 0, false)}
              className="h-10 rounded bg-slate-800 text-xs font-bold text-slate-100 active:bg-amber-600"
            >
              S
            </button>
            <button
              onPointerDown={() => onVirtualMove(1, 0, false)}
              onPointerUp={() => onVirtualMove(0, 0, false)}
              onPointerLeave={() => onVirtualMove(0, 0, false)}
              className="h-10 rounded bg-slate-800 text-xs font-bold text-slate-100 active:bg-amber-600"
            >
              D
            </button>
          </div>
        </div>
      )}

      {/* Collapsible Unified Bottom Action Dock */}
      <div className="flex flex-col items-center">
        <button
          onClick={() => setDockCollapsed((c) => !c)}
          className="pointer-events-auto mb-1.5 rounded-md border border-slate-700/80 bg-[#090c12]/88 px-3 py-1 text-[11px] font-medium text-slate-300 hover:text-amber-300"
        >
          {dockCollapsed ? 'Show Controls' : 'Hide Controls'}
        </button>

        {!dockCollapsed && (
          <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 rounded-xl border border-slate-700/75 bg-[#090c12]/88 px-3 py-2 shadow-2xl max-w-4xl">
            <button
              onClick={() => onAttack(false)}
              className="rounded-lg bg-amber-600 hover:bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 whitespace-nowrap"
            >
              Attack (J)
            </button>
            <button
              onClick={() => onAttack(true)}
              className="rounded-lg border border-sky-500/50 bg-sky-950/70 hover:bg-sky-900/80 px-3 py-2 text-xs font-semibold text-sky-200 whitespace-nowrap"
            >
              Cast Spell (K)
            </button>
            <button
              onClick={onInteract}
              className="rounded-lg border border-slate-600 bg-slate-800 hover:bg-slate-700 px-3 py-2 text-xs font-semibold text-slate-100 whitespace-nowrap"
            >
              Interact / Loot / Drive (E)
            </button>
            <button
              onClick={onBarricade}
              className="rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 px-2.5 py-2 text-xs text-slate-200 whitespace-nowrap"
            >
              Barricade (B)
            </button>
            <button
              onClick={onRepairVehicle}
              className="rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 px-2.5 py-2 text-xs text-slate-200 whitespace-nowrap"
            >
              Repair (R)
            </button>
            <button
              onClick={onToggleCrouch}
              className={`rounded-lg border px-2.5 py-2 text-xs whitespace-nowrap ${
                p.stance === 'crouch'
                  ? 'border-emerald-500 bg-emerald-500/20 text-emerald-200'
                  : 'border-slate-700 bg-slate-900 text-slate-200'
              }`}
            >
              Sneak (C)
            </button>
            <button
              onClick={onLockTarget}
              className={`rounded-lg border px-2.5 py-2 text-xs whitespace-nowrap ${
                p.lockedTargetId
                  ? 'border-amber-500 bg-amber-500/20 text-amber-200'
                  : 'border-slate-700 bg-slate-900 text-slate-200'
              }`}
            >
              Lock (Tab)
            </button>
            <button
              onClick={onToggleFlashlight}
              className={`rounded-lg border px-2.5 py-2 text-xs whitespace-nowrap ${
                p.flashlightOn
                  ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                  : 'border-slate-700 bg-slate-900 text-slate-200'
              }`}
            >
              Light (F)
            </button>
            <button
              onClick={onToggleBinoculars}
              className={`rounded-lg border px-2.5 py-2 text-xs whitespace-nowrap ${
                p.binocularsActive
                  ? 'border-sky-400 bg-sky-400/20 text-sky-200'
                  : 'border-slate-700 bg-slate-900 text-slate-200'
              }`}
            >
              Binoculars (V)
            </button>
            <div className="flex items-center gap-1 border-l border-slate-700 pl-2">
              <button
                onClick={() => onRotateCamera(-0.45)}
                className="rounded border border-slate-700 bg-slate-900 px-2 py-2 text-xs text-slate-300"
                title="Rotate Camera Left (Q)"
              >
                ↺
              </button>
              <button
                onClick={() => onRotateCamera(0.45)}
                className="rounded border border-slate-700 bg-slate-900 px-2 py-2 text-xs text-slate-300"
                title="Rotate Camera Right (T)"
              >
                ↻
              </button>
              <button
                onClick={() => onZoomCamera(-0.15)}
                className="rounded border border-slate-700 bg-slate-900 px-2 py-2 text-xs text-slate-300"
                title="Zoom In"
              >
                +
              </button>
              <button
                onClick={() => onZoomCamera(0.15)}
                className="rounded border border-slate-700 bg-slate-900 px-2 py-2 text-xs text-slate-300"
                title="Zoom Out"
              >
                −
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
