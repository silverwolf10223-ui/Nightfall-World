import { useCallback, useEffect, useRef, useState } from 'react';
import { CharacterSetupModal } from './components/CharacterSetupModal';
import { ActiveDrawer, GameHud } from './components/GameHud';
import { GameModals } from './components/GameModals';
import { MainMenuOverlay } from './components/MainMenuOverlay';
import { createInitialQuests, createWorldNpcs } from './data/worldCatalog';
import { diagnostics } from './engine/DiagnosticsLogger';
import { GameSimulation, HudNotification, InputState, NpcDialogueChoice, NpcDialogueScene } from './engine/GameSimulation';
import { ProceduralAssets } from './engine/ProceduralAssets';
import {
  createNewWorldState,
  deleteSaveSlot,
  listSaveSlots,
  loadSaveSlot,
  loadSettings,
  resetAllWorldsSaves,
  saveSettings,
  saveWorldState,
} from './engine/SaveManager';
import { WorldRenderer } from './engine/WorldRenderer';
import {
  BiomeId,
  CharacterCustomization,
  DifficultyMode,
  GraphicsSettings,
  NightFallWorldState,
  SaveSlotSummary,
  StoryGenre,
  WeatherType,
} from './types/game';

type AppScreen = 'loading' | 'menu' | 'setup' | 'playing';

export default function App() {
  const [screen, setScreen] = useState<AppScreen>('loading');
  const [loadPct, setLoadPct] = useState(12);
  const [loadLabel, setLoadLabel] = useState('Initializing independent NightFall: Worlds core...');

  const [settings, setSettings] = useState<GraphicsSettings>(() => loadSettings());
  const [saves, setSaves] = useState<SaveSlotSummary[]>(() => listSaveSlots());
  const [activeState, setActiveState] = useState<NightFallWorldState | null>(null);
  const [drawer, setDrawer] = useState<ActiveDrawer>(null);
  const [dialogueScene, setDialogueScene] = useState<NpcDialogueScene | null>(null);
  const [notifications, setNotifications] = useState<HudNotification[]>([]);
  const [touchPadOpen, setTouchPadOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const [isOffline, setIsOffline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );

  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<WorldRenderer | null>(null);
  const simRef = useRef<GameSimulation | null>(null);
  const assetsRef = useRef<ProceduralAssets | null>(null);
  const worldStateRef = useRef<NightFallWorldState | null>(null);
  const screenRef = useRef<AppScreen>('loading');
  const drawerRef = useRef<ActiveDrawer>(null);
  const keysRef = useRef<Set<string>>(new Set());
  const virtualMoveRef = useRef<{ x: number; y: number; sprint: boolean }>({ x: 0, y: 0, sprint: false });

  screenRef.current = screen;
  drawerRef.current = drawer;

  const pushNotify = useCallback((text: string, tone: HudNotification['tone'] = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setNotifications((prev) => [{ id, text, tone }, ...prev].slice(0, 4));
    setTimeout(() => {
      setNotifications((prev) => prev.filter((x) => x.id !== id));
    }, 4500);
  }, []);

  const persistCurrentState = useCallback((asCheckpoint = false) => {
    const st = worldStateRef.current;
    if (!st) return;
    const thumb = rendererRef.current?.captureThumbnail();
    if (thumb) st.thumbnailDataUrl = thumb;
    saveWorldState(st, asCheckpoint);
    setSaves(listSaveSlots());
  }, []);

  // Boot sequence (Single accurate loading screen + persistent Three.js canvas)
  useEffect(() => {
    let cancelled = false;
    const mount = canvasMountRef.current;
    if (!mount) return;

    const boot = async () => {
      diagnostics.log('startup', 'info', 'NightFall: Worlds boot sequence started.');
      setLoadPct(18);
      setLoadLabel('Verifying independent save slots & checkpoints...');
      await new Promise((r) => setTimeout(r, 90));
      if (cancelled) return;

      const assets = new ProceduralAssets();
      assets.setVolume(settings.masterVolume);
      assetsRef.current = assets;

      const sim = new GameSimulation(assets, pushNotify, (st) => {
        saveWorldState(st, true);
        setSaves(listSaveSlots());
      });
      simRef.current = sim;

      setLoadPct(48);
      setLoadLabel('Generating procedural PBR materials & 3D terrain...');
      await new Promise((r) => setTimeout(r, 90));
      if (cancelled) return;

      // Preview background world for live transparent main menu
      const previewWorld = createNewWorldState({
        slotId: 'menu-preview',
        protagonistId: 'elena-vance',
        name: 'Elena Vance',
        gender: 'female',
        skinTone: '#e8bea0',
        hairStyle: 'ponytail',
        hairColor: '#2c1e18',
        jacketColor: '#7c2d2d',
        pantsColor: '#262d3a',
        outfitStyle: 'survivor_jacket',
        backpackStyle: 'rucksack',
        difficulty: 'survivor',
        genre: 'apocalypse',
      });
      worldStateRef.current = previewWorld;

      const renderer = new WorldRenderer(mount, settings, assets, (dt) => {
        if (!worldStateRef.current || !simRef.current) return null;
        if (screenRef.current !== 'playing' || drawerRef.current !== null) {
          return worldStateRef.current;
        }
        const k = keysRef.current;
        const vm = virtualMoveRef.current;
        const moveX =
          (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) -
          (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) +
          vm.x;
        const moveY =
          (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) -
          (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) +
          vm.y;
        const input: InputState = {
          moveX: Math.max(-1, Math.min(1, moveX)),
          moveY: Math.max(-1, Math.min(1, moveY)),
          sprint: k.has('ShiftLeft') || k.has('ShiftRight') || vm.sprint,
          crouch: k.has('KeyC') || worldStateRef.current.player.stance === 'crouch',
          jump: k.has('Space'),
        };
        const updated = simRef.current.step(
          worldStateRef.current,
          dt,
          input,
          renderer.getCameraYaw()
        );
        // Sync lightweight HUD snapshot at ~12Hz via state refresh
        return updated;
      });
      rendererRef.current = renderer;

      setLoadPct(86);
      setLoadLabel('Preloading biome meshes, lighting & weather...');
      await new Promise((r) => setTimeout(r, 110));
      if (cancelled) return;

      setLoadPct(100);
      setLoadLabel('World ready.');
      diagnostics.log('startup', 'info', 'NightFall: Worlds boot completed cleanly.');
      setTimeout(() => {
        if (!cancelled) setScreen('menu');
      }, 150);
    };

    void boot();

    const onVisibility = () => {
      rendererRef.current?.setSuspended(document.hidden);
    };
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      rendererRef.current?.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Periodic UI state sync during active gameplay
  useEffect(() => {
    if (screen !== 'playing') return;
    const id = window.setInterval(() => {
      if (worldStateRef.current) {
        setActiveState({ ...worldStateRef.current });
      }
    }, 120);
    return () => clearInterval(id);
  }, [screen]);

  // Keyboard bindings
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (screenRef.current !== 'playing') return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      keysRef.current.add(e.code);

      if (e.code === 'Escape') {
        if (drawerRef.current) {
          setDrawer(null);
        } else {
          persistCurrentState(true);
          rendererRef.current?.setMenuOrbitMode(true);
          setScreen('menu');
        }
        return;
      }

      if (drawerRef.current) return;
      const st = worldStateRef.current;
      const sim = simRef.current;
      if (!st || !sim) return;

      if (e.code === 'KeyJ') sim.performAttack(st, false);
      else if (e.code === 'KeyK') sim.performAttack(st, true);
      else if (e.code === 'KeyE') {
        sim.interactNearest(st, (npc) => {
          setDialogueScene(sim.buildNpcDialogue(st, npc));
          setDrawer('dialogue');
        });
      } else if (e.code === 'KeyB') sim.barricadeNearestDoor(st);
      else if (e.code === 'KeyR') sim.repairNearestVehicle(st);
      else if (e.code === 'KeyC') {
        st.player.stance = st.player.stance === 'crouch' ? 'stand' : 'crouch';
      } else if (e.code === 'KeyF') {
        st.player.flashlightOn = !st.player.flashlightOn;
      } else if (e.code === 'KeyV') {
        st.player.binocularsActive = !st.player.binocularsActive;
      } else if (e.code === 'Tab') {
        e.preventDefault();
        sim.lockNearestTarget(st);
      } else if (e.code === 'KeyQ') {
        rendererRef.current?.adjustCameraYaw(-0.35);
      } else if (e.code === 'KeyT') {
        rendererRef.current?.adjustCameraYaw(0.35);
      } else if (e.code === 'KeyM') {
        setDrawer('map');
      } else if (e.code === 'KeyI') {
        setDrawer('inventory');
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.code);
    };

    const onWheel = (e: WheelEvent) => {
      if (screenRef.current !== 'playing' || drawerRef.current !== null) return;
      const nextZoom = Math.max(0.65, Math.min(1.65, settings.cameraZoom + (e.deltaY > 0 ? 0.1 : -0.1)));
      const updated = { ...settings, cameraZoom: nextZoom };
      setSettings(updated);
      saveSettings(updated);
      rendererRef.current?.updateSettings(updated);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('wheel', onWheel, { passive: true });
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('wheel', onWheel);
    };
  }, [persistCurrentState, settings]);

  const handleUpdateSettings = (next: GraphicsSettings) => {
    setSettings(next);
    saveSettings(next);
    rendererRef.current?.updateSettings(next);
  };

  const handleContinue = (slotId: string) => {
    const { state, recoveredFromCheckpoint } = loadSaveSlot(slotId);
    if (!state) {
      pushNotify('Could not load save slot.', 'warn');
      return;
    }
    worldStateRef.current = state;
    setActiveState({ ...state });
    setDrawer(null);
    rendererRef.current?.setMenuOrbitMode(false);
    setScreen('playing');
    if (recoveredFromCheckpoint) {
      pushNotify('Recovered world state from backup checkpoint.', 'warn');
    } else {
      pushNotify(`Resumed ${state.character.name} on Day ${state.time.day}.`, 'info');
    }
  };

  const handleStartNewWorld = (data: {
    character: CharacterCustomization;
    difficulty: DifficultyMode;
    genre: StoryGenre;
  }) => {
    const slotId = `slot-${Date.now()}`;
    const fresh = createNewWorldState({
      slotId,
      protagonistId: data.character.protagonistId,
      name: data.character.name,
      gender: data.character.gender,
      skinTone: data.character.skinTone,
      hairStyle: data.character.hairStyle,
      hairColor: data.character.hairColor,
      jacketColor: data.character.jacketColor,
      pantsColor: data.character.pantsColor,
      outfitStyle: data.character.outfitStyle,
      backpackStyle: data.character.backpackStyle,
      difficulty: data.difficulty,
      genre: data.genre,
    });
    saveWorldState(fresh, true);
    setSaves(listSaveSlots());
    worldStateRef.current = fresh;
    setActiveState({ ...fresh });
    setDrawer(null);
    rendererRef.current?.setMenuOrbitMode(false);
    setScreen('playing');
    pushNotify(`Entered NightFall: Worlds (${data.genre}).`, 'info');
  };

  const handleReturnToMenu = () => {
    persistCurrentState(true);
    setDrawer(null);
    rendererRef.current?.setMenuOrbitMode(true);
    setScreen('menu');
  };

  const handleTeleportBiome = (biome: BiomeId) => {
    const st = worldStateRef.current;
    if (!st) return;
    const coords: Record<BiomeId, [number, number]> = {
      suburbs: [0, 0],
      city: [94, 4],
      forest: [-108, -14],
      desert: [-10, 118],
      military: [136, -92],
      medieval: [2, -26],
    };
    const [tx, tz] = coords[biome];
    st.player.x = tx;
    st.player.z = tz;
    st.player.insideBuildingId = null;
    setActiveState({ ...st });
    pushNotify(`Traveled to ${biome}.`, 'info');
  };

  const handleUseItem = (id: string) => {
    if (!worldStateRef.current || !simRef.current) return;
    simRef.current.useOrEquipItem(worldStateRef.current, id);
    setActiveState({ ...worldStateRef.current });
  };

  const handleDialogueChoice = (npcId: string, choice: NpcDialogueChoice) => {
    if (!worldStateRef.current || !simRef.current) return '';
    const reply = simRef.current.applyDialogueChoice(worldStateRef.current, npcId, choice);
    setActiveState({ ...worldStateRef.current });
    return reply;
  };

  const handleResetStory = () => {
    const st = worldStateRef.current;
    if (!st) return;
    st.quests = createInitialQuests(st.genre);
    st.npcs = createWorldNpcs(st.genre);
    st.storyDecisions = {};
    saveWorldState(st, true);
    setActiveState({ ...st });
    pushNotify('Story quests and NPC storylines reset (inventory & map preserved).', 'info');
  };

  const handleFullReset = () => {
    resetAllWorldsSaves();
    setSaves([]);
    setDrawer(null);
    rendererRef.current?.setMenuOrbitMode(true);
    setScreen('menu');
    pushNotify('NightFall: Worlds saves cleared.', 'warn');
  };

  const isDead = screen === 'playing' && activeState && activeState.survival.hp <= 0;

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#090c12]">
      {/* Dedicated Persistent 3D WebGL Canvas Mount */}
      <div
        ref={canvasMountRef}
        onClick={() => {
          if (screen === 'playing' && drawer === null && worldStateRef.current && simRef.current) {
            simRef.current.performAttack(worldStateRef.current, false);
          }
        }}
        className="fixed inset-0 z-0"
      />

      {/* Single Accurate Boot Loading Screen */}
      {screen === 'loading' && (
        <div className="fixed inset-0 z-40 flex flex-col items-center justify-center bg-[#080b12] p-6">
          <div className="w-full max-w-md space-y-4 text-center">
            <p className="text-xs font-semibold uppercase tracking-widest text-amber-400">
              NightFall: Worlds
            </p>
            <h1 className="font-display text-3xl font-bold text-slate-100">
              Preparing Open World
            </h1>
            <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-amber-500 transition-all duration-200"
                style={{ width: `${loadPct}%` }}
              />
            </div>
            <div className="flex justify-between text-xs text-slate-400 font-mono-tabular">
              <span>{loadLabel}</span>
              <span>{loadPct}%</span>
            </div>
          </div>
        </div>
      )}

      {/* Simplified Transparent Main Menu over Live 3D Background */}
      {screen === 'menu' && (
        <MainMenuOverlay
          saves={saves}
          settings={settings}
          onUpdateSettings={handleUpdateSettings}
          onContinue={handleContinue}
          onNewWorld={() => setScreen('setup')}
          onDeleteSave={(id) => {
            deleteSaveSlot(id);
            setSaves(listSaveSlots());
          }}
          onOpenAdmin={() => setDrawer('admin')}
        />
      )}

      {/* One-Time Character & Difficulty Selection */}
      {screen === 'setup' && (
        <CharacterSetupModal
          onCancel={() => setScreen('menu')}
          onConfirm={handleStartNewWorld}
        />
      )}

      {/* Gameplay HUD (Never mounted behind menus!) */}
      {screen === 'playing' && activeState && (
        <GameHud
          state={activeState}
          notifications={notifications}
          touchPadOpen={touchPadOpen}
          onToggleTouchPad={() => setTouchPadOpen((v) => !v)}
          onOpenDrawer={(d) => setDrawer(d)}
          onAttack={(spell) => {
            if (worldStateRef.current && simRef.current) {
              simRef.current.performAttack(worldStateRef.current, Boolean(spell));
            }
          }}
          onInteract={() => {
            if (worldStateRef.current && simRef.current) {
              simRef.current.interactNearest(worldStateRef.current, (npc) => {
                setDialogueScene(simRef.current!.buildNpcDialogue(worldStateRef.current!, npc));
                setDrawer('dialogue');
              });
            }
          }}
          onBarricade={() => {
            if (worldStateRef.current && simRef.current) {
              simRef.current.barricadeNearestDoor(worldStateRef.current);
            }
          }}
          onRepairVehicle={() => {
            if (worldStateRef.current && simRef.current) {
              simRef.current.repairNearestVehicle(worldStateRef.current);
            }
          }}
          onToggleCrouch={() => {
            if (worldStateRef.current) {
              worldStateRef.current.player.stance =
                worldStateRef.current.player.stance === 'crouch' ? 'stand' : 'crouch';
            }
          }}
          onToggleFlashlight={() => {
            if (worldStateRef.current) {
              worldStateRef.current.player.flashlightOn = !worldStateRef.current.player.flashlightOn;
            }
          }}
          onToggleBinoculars={() => {
            if (worldStateRef.current) {
              worldStateRef.current.player.binocularsActive = !worldStateRef.current.player.binocularsActive;
            }
          }}
          onLockTarget={() => {
            if (worldStateRef.current && simRef.current) {
              simRef.current.lockNearestTarget(worldStateRef.current);
            }
          }}
          onRotateCamera={(d) => rendererRef.current?.adjustCameraYaw(d)}
          onZoomCamera={(d) => {
            const next = {
              ...settings,
              cameraZoom: Math.max(0.65, Math.min(1.65, settings.cameraZoom + d)),
            };
            handleUpdateSettings(next);
          }}
          onManualSave={() => {
            persistCurrentState(true);
            pushNotify('World progress saved with thumbnail.', 'loot');
          }}
          onReturnToMenu={handleReturnToMenu}
          onVirtualMove={(x, y, sprint = false) => {
            virtualMoveRef.current = { x, y, sprint };
          }}
        />
      )}

      {/* Drawers (Map, Inventory, Skills, Missions, NPC Dialogue, Admin/Diagnostics) */}
      {(activeState || worldStateRef.current) && (
        <GameModals
          drawer={drawer}
          state={activeState || worldStateRef.current!}
          dialogueScene={dialogueScene}
          onClose={() => setDrawer(null)}
          onUseItem={handleUseItem}
          onDialogueChoice={handleDialogueChoice}
          onSpawnAdminItem={(id) => {
            if (worldStateRef.current && simRef.current) {
              simRef.current.spawnAdminItem(worldStateRef.current, id);
              setActiveState({ ...worldStateRef.current });
            }
          }}
          onTeleportBiome={handleTeleportBiome}
          onAdvanceTime={(h) => {
            if (worldStateRef.current) {
              worldStateRef.current.time.inGameSeconds += h * 3600;
              setActiveState({ ...worldStateRef.current });
            }
          }}
          onSetWeather={(w: WeatherType) => {
            if (worldStateRef.current) {
              worldStateRef.current.time.weather = w;
              setActiveState({ ...worldStateRef.current });
            }
          }}
          onHealAll={() => {
            const st = worldStateRef.current;
            if (!st) return;
            st.survival.hp = st.survival.maxHp;
            st.survival.stamina = st.survival.maxStamina;
            st.survival.mana = st.survival.maxMana;
            st.survival.hunger = 100;
            st.survival.thirst = 100;
            st.survival.fatigue = 0;
            st.survival.injuries = [];
            setActiveState({ ...st });
            pushNotify('Survivor restored to full health and needs.', 'info');
          }}
          onResetStory={handleResetStory}
          onFullReset={handleFullReset}
        />
      )}

      {/* Checkpoint Recovery Modal on Death */}
      {isDead && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-4">
          <div className="max-w-sm w-full rounded-xl border border-rose-700/60 bg-[#120b0f] p-6 text-center space-y-4">
            <h2 className="font-display text-2xl font-bold text-rose-200">Survivor Down</h2>
            <p className="text-xs text-slate-300">
              Recover at your last saved checkpoint with your explored map and inventory preserved.
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  if (activeState) handleContinue(activeState.slotId);
                }}
                className="w-full rounded-lg bg-amber-600 hover:bg-amber-500 py-2.5 text-sm font-bold text-slate-950"
              >
                Recover Checkpoint
              </button>
              <button
                onClick={handleReturnToMenu}
                className="w-full rounded-lg border border-slate-700 py-2 text-xs font-semibold text-slate-300"
              >
                Main Menu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quiet Offline Mode Badge */}
      {isOffline && (
        <div className="fixed bottom-3 left-3 z-50 rounded-md border border-amber-500/40 bg-[#0d121c]/90 px-2.5 py-1 text-[11px] font-medium text-amber-300">
          Offline Mode Active
        </div>
      )}
    </div>
  );
}
