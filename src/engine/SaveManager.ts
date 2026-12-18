import {
  DifficultyMode,
  GraphicsSettings,
  NightFallWorldState,
  SaveSlotSummary,
  StoryGenre,
} from '../types/game';
import {
  createInitialQuests,
  createInitialSkills,
  createInitialZombies,
  createWorldBuildings,
  createWorldNpcs,
  createWorldVehicles,
  getBiomeAt,
  makeItem,
  PROTAGONISTS,
  WORLDS_VERSION,
} from '../data/worldCatalog';
import { diagnostics } from './DiagnosticsLogger';

// Independent storage namespace from NightFall: Story!
const SAVES_KEY = 'nf_worlds_saves_v1';
const SETTINGS_KEY = 'nf_worlds_settings_v1';
const CHECKPOINT_KEY = 'nf_worlds_checkpoint_v1';

export const DEFAULT_GRAPHICS_SETTINGS: GraphicsSettings = {
  preset: 'high',
  textureQuality: 'high',
  shadowQuality: 'medium',
  renderDistance: 150,
  fpsTarget: 60,
  adaptiveRendering: true,
  cameraZoom: 1.0,
  masterVolume: 0.55,
};

function computeChecksum(payload: Omit<NightFallWorldState, 'checksum'>): string {
  const str = `${payload.slotId}|${payload.character.name}|${payload.time.day}|${payload.inventory.length}|${Math.round(payload.player.x)}|${Math.round(payload.player.z)}`;
  let hash = 2166136261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}

export function loadSettings(): GraphicsSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_GRAPHICS_SETTINGS;
    return { ...DEFAULT_GRAPHICS_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_GRAPHICS_SETTINGS;
  }
}

export function saveSettings(settings: GraphicsSettings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch (e) {
    diagnostics.log('gameplay', 'warn', `Failed to save settings: ${String(e)}`);
  }
}

export function listSaveSlots(): SaveSlotSummary[] {
  try {
    const raw = localStorage.getItem(SAVES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Record<string, NightFallWorldState>;
    return Object.values(parsed)
      .map((s) => {
        const { checksum, ...rest } = s;
        const valid = !checksum || computeChecksum(rest) === checksum;
        return {
          slotId: s.slotId,
          characterName: s.character?.name || 'Unknown Survivor',
          genre: s.genre || 'apocalypse',
          difficulty: s.difficulty || 'survivor',
          day: s.time?.day || 1,
          biome: getBiomeAt(s.player?.x || 0, s.player?.z || 0, s.genre || 'apocalypse'),
          hp: Math.round(s.survival?.hp ?? 100),
          savedAt: s.savedAt || Date.now(),
          thumbnailDataUrl: s.thumbnailDataUrl,
          corrupted: !valid,
        };
      })
      .sort((a, b) => b.savedAt - a.savedAt);
  } catch (err) {
    diagnostics.log('crash', 'error', `Save slot index read error: ${String(err)}`);
    return [];
  }
}

export function loadSaveSlot(slotId: string): { state: NightFallWorldState | null; recoveredFromCheckpoint: boolean } {
  try {
    const raw = localStorage.getItem(SAVES_KEY);
    if (raw) {
      const map = JSON.parse(raw) as Record<string, NightFallWorldState>;
      const found = map[slotId];
      if (found && found.player && found.character) {
        return { state: found, recoveredFromCheckpoint: false };
      }
    }
  } catch (err) {
    diagnostics.log('crash', 'error', `Corrupted save detected on ${slotId}: ${String(err)}`);
  }

  // Corrupted-save recovery from checkpoint
  try {
    const cpRaw = localStorage.getItem(`${CHECKPOINT_KEY}_${slotId}`);
    if (cpRaw) {
      const cp = JSON.parse(cpRaw) as NightFallWorldState;
      diagnostics.log('gameplay', 'warn', `Recovered slot ${slotId} from backup checkpoint.`);
      return { state: cp, recoveredFromCheckpoint: true };
    }
  } catch {
    // Ignore
  }
  return { state: null, recoveredFromCheckpoint: false };
}

export function saveWorldState(state: NightFallWorldState, asCheckpoint = false) {
  try {
    const copy: NightFallWorldState = {
      ...state,
      version: WORLDS_VERSION,
      savedAt: Date.now(),
    };
    const { checksum: _ignore, ...rest } = copy;
    copy.checksum = computeChecksum(rest);

    const raw = localStorage.getItem(SAVES_KEY);
    const map: Record<string, NightFallWorldState> = raw ? JSON.parse(raw) : {};
    map[copy.slotId] = copy;
    localStorage.setItem(SAVES_KEY, JSON.stringify(map));

    if (asCheckpoint) {
      localStorage.setItem(`${CHECKPOINT_KEY}_${copy.slotId}`, JSON.stringify(copy));
    }
  } catch (err) {
    diagnostics.log('gameplay', 'error', `Save failed: ${String(err)}`);
  }
}

export function deleteSaveSlot(slotId: string) {
  try {
    const raw = localStorage.getItem(SAVES_KEY);
    if (!raw) return;
    const map = JSON.parse(raw) as Record<string, NightFallWorldState>;
    delete map[slotId];
    localStorage.setItem(SAVES_KEY, JSON.stringify(map));
    localStorage.removeItem(`${CHECKPOINT_KEY}_${slotId}`);
  } catch {
    // Ignore
  }
}

export function resetAllWorldsSaves() {
  localStorage.removeItem(SAVES_KEY);
  for (let i = localStorage.length - 1; i >= 0; i--) {
    const k = localStorage.key(i);
    if (k && k.startsWith(CHECKPOINT_KEY)) {
      localStorage.removeItem(k);
    }
  }
  diagnostics.log('gameplay', 'warn', 'Full NightFall: Worlds reset performed. NightFall: Story saves untouched.');
}

export function createNewWorldState(opts: {
  slotId: string;
  protagonistId: string;
  name: string;
  gender: 'female' | 'male';
  skinTone: string;
  hairStyle: 'short' | 'shoulder' | 'ponytail' | 'tousled' | 'braid';
  hairColor: string;
  jacketColor: string;
  pantsColor: string;
  outfitStyle: 'survivor_jacket' | 'tactical_coat' | 'ranger_vest' | 'warden_cloak';
  backpackStyle: 'rucksack' | 'sling' | 'military_pack' | 'none';
  difficulty: DifficultyMode;
  genre: StoryGenre;
}): NightFallWorldState {
  const preset = PROTAGONISTS.find((p) => p.id === opts.protagonistId) || PROTAGONISTS[0];
  const skills = createInitialSkills(preset.starterBonuses);

  const starterItems =
    opts.genre === 'medieval'
      ? [
          makeItem('warden_longsword', 1, true),
          makeItem('yew_longbow', 1, false),
          makeItem('leather_duster', 1, true),
          makeItem('herbal_poultice', 2),
          makeItem('smoked_venison', 2),
          makeItem('purified_water', 2),
          makeItem('timber_plank', 3),
          makeItem('spell_ember_lance', 1, true),
        ]
      : [
          makeItem('crowbar', 1, true),
          makeItem('service_pistol', 1, false),
          makeItem('ammo_pack', 2),
          makeItem('leather_duster', 1, true),
          makeItem('sterile_bandage', 3),
          makeItem('canned_ration', 2),
          makeItem('purified_water', 2),
          makeItem('timber_plank', 3),
          makeItem('camping_kit', 1),
        ];

  return {
    version: WORLDS_VERSION,
    slotId: opts.slotId,
    savedAt: Date.now(),
    genre: opts.genre,
    difficulty: opts.difficulty,
    character: {
      protagonistId: opts.protagonistId,
      name: opts.name.trim() || preset.name,
      gender: opts.gender,
      skinTone: opts.skinTone,
      hairStyle: opts.hairStyle,
      hairColor: opts.hairColor,
      jacketColor: opts.jacketColor,
      pantsColor: opts.pantsColor,
      outfitStyle: opts.outfitStyle,
      backpackStyle: opts.backpackStyle,
    },
    player: {
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      rotationY: 0,
      stance: 'stand',
      sprinting: false,
      binocularsActive: false,
      flashlightOn: false,
      lockedTargetId: null,
      activeVehicleId: null,
      insideBuildingId: null,
      campPos: null,
      attackAnimTime: 0,
      attackDir: 0,
      hitFlash: 0,
    },
    survival: {
      hp: 100,
      maxHp: 100,
      stamina: 100,
      maxStamina: 100,
      mana: 60,
      maxMana: 60,
      hunger: 88,
      thirst: 88,
      fatigue: 10,
      oxygen: 100,
      temperature: 37.0,
      wetness: 0,
      infectionRisk: 0,
      injuries: [],
    },
    skills,
    inventory: starterItems,
    equippedWeaponId: starterItems[0].id,
    equippedArmorId: 'leather_duster',
    equippedSpellId: opts.genre === 'medieval' ? 'spell_ember_lance' : null,
    time: {
      inGameSeconds: 9 * 3600 + 30 * 60, // 09:30 AM crisp daylight start
      day: 1,
      season: 'autumn',
      weather: 'clear',
      weatherTimer: 120,
      respawnsToday: 0,
      lastWaterReplenishDay: 1,
    },
    economy: {
      coins: 120,
      bountyHeat: 0,
      ownedBusinesses: [],
      factionRep: {
        wardens: 15,
        vanguard: 0,
        syndicate: 0,
        scholars: 10,
        secret_order: 0,
      },
      territorialControl: {
        suburbs: 'wardens',
        city: 'contested',
        forest: 'secret_order',
        desert: 'syndicate',
        military: 'vanguard',
        medieval: 'wardens',
      },
      rumors: [
        'Pit stop water cisterns along Redrock Highway replenish every 7 days.',
        'A Sentinel heavy tank sits damaged inside Fort Ironclad, guarded by armored infected.',
      ],
    },
    exploredTiles: { '0,0': true },
    buildings: createWorldBuildings(opts.genre),
    vehicles: createWorldVehicles(opts.genre),
    zombies: createInitialZombies(opts.genre),
    npcs: createWorldNpcs(opts.genre),
    quests: createInitialQuests(opts.genre),
    storyDecisions: {},
    unlockedEndings: [],
  };
}
