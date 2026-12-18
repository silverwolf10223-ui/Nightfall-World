export type GraphicsPreset = 'low' | 'medium' | 'high' | 'ultra';
export type TextureQuality = 'low' | 'medium' | 'high';
export type ShadowQuality = 'off' | 'low' | 'medium' | 'high';
export type FpsOption = 30 | 60 | 'adaptive';
export type StoryGenre = 'apocalypse' | 'medieval';
export type DifficultyMode = 'story' | 'survivor' | 'hardcore' | 'nightmare';
export type WeatherType = 'clear' | 'overcast' | 'rain' | 'storm' | 'fog' | 'snow';
export type SeasonType = 'spring' | 'summer' | 'autumn' | 'winter';
export type BodyGender = 'female' | 'male';
export type BodyPart = 'head' | 'torso' | 'arm' | 'leg';

export interface GraphicsSettings {
  preset: GraphicsPreset;
  textureQuality: TextureQuality;
  shadowQuality: ShadowQuality;
  renderDistance: number; // 65 to 220 meters
  fpsTarget: FpsOption;
  adaptiveRendering: boolean;
  cameraZoom: number; // 0.65 to 1.65
  masterVolume: number; // 0 to 1
}

export interface CharacterCustomization {
  protagonistId: string;
  name: string;
  gender: BodyGender;
  skinTone: string;
  hairStyle: 'short' | 'shoulder' | 'ponytail' | 'tousled' | 'braid';
  hairColor: string;
  jacketColor: string;
  pantsColor: string;
  outfitStyle: 'survivor_jacket' | 'tactical_coat' | 'ranger_vest' | 'warden_cloak';
  backpackStyle: 'rucksack' | 'sling' | 'military_pack' | 'none';
}

export type ItemCategory =
  | 'weapon'
  | 'ranged'
  | 'armor'
  | 'medical'
  | 'food'
  | 'resource'
  | 'legendary'
  | 'spell'
  | 'tool';

export type ItemRarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';

export interface GameItem {
  id: string;
  name: string;
  category: ItemCategory;
  rarity: ItemRarity;
  weight: number;
  value: number;
  description: string;
  damage?: number;
  range?: number;
  armor?: number;
  durability?: number;
  maxDurability?: number;
  healAmount?: number;
  hungerRestore?: number;
  thirstRestore?: number;
  fatigueRestore?: number;
  staminaCost?: number;
  manaCost?: number;
  qty: number;
  equipped?: boolean;
  genre?: StoryGenre | 'both';
  cardAccent: string;
  glyph: string;
}

export type SkillId =
  | 'combat'
  | 'marksmanship'
  | 'stealth'
  | 'survival'
  | 'mechanics'
  | 'medicine'
  | 'arcanaSpeech';

export interface SkillSpec {
  id: SkillId;
  name: string;
  level: number;
  xp: number;
  nextXp: number;
  perksUnlocked: string[];
  description: string;
}

export interface InjuryState {
  id: string;
  part: BodyPart;
  type: 'laceration' | 'fracture' | 'bruise' | 'infection';
  severity: number; // 1 to 100
  bandaged: boolean;
  splinted: boolean;
}

export interface SurvivalState {
  hp: number;
  maxHp: number;
  stamina: number;
  maxStamina: number;
  mana: number;
  maxMana: number;
  hunger: number; // 0 = starving, 100 = full
  thirst: number; // 0 = dehydrated, 100 = hydrated
  fatigue: number; // 0 = rested, 100 = exhausted
  oxygen: number; // 0 to 100 (underwater)
  temperature: number; // Celsius body comfort
  wetness: number; // 0 to 100
  infectionRisk: number; // 0 to 100
  injuries: InjuryState[];
}

export type BiomeId = 'suburbs' | 'city' | 'forest' | 'desert' | 'military' | 'medieval';

export type BuildingKind =
  | 'hospital'
  | 'military_base'
  | 'government_facility'
  | 'gas_station'
  | 'shopping_mall'
  | 'mail_center'
  | 'house'
  | 'grocery'
  | 'garage'
  | 'pit_stop'
  | 'keep'
  | 'blacksmith'
  | 'tavern';

export interface InteriorRoom {
  id: string;
  name: string;
  offsetX: number;
  offsetZ: number;
  width: number;
  depth: number;
  explored: boolean;
}

export interface DoorState {
  id: string;
  worldX: number;
  worldZ: number;
  rotationY: number;
  isOpen: boolean;
  isLocked: boolean;
  barricadeHp: number; // 0 = unbarricaded, max 100
  breached: boolean;
}

export interface LootContainer {
  id: string;
  name: string;
  worldX: number;
  worldZ: number;
  looted: boolean;
  categoryHint: ItemCategory | 'fuel' | 'mixed';
  items: GameItem[];
}

export interface WorldBuilding {
  id: string;
  name: string;
  kind: BuildingKind;
  biome: BiomeId;
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  rotationY: number;
  damaged: boolean;
  boardedUp: boolean;
  secured: boolean;
  factionOwner?: FactionId;
  fuelReserve?: number; // for gas stations & pit stops
  waterReserve?: number; // weekly replenished pit stop water
  rooms: InteriorRoom[];
  doors: DoorState[];
  containers: LootContainer[];
}

export type VehicleKind = 'sedan' | 'pickup' | 'van' | 'box_truck' | 'humvee' | 'tank';

export interface WorldVehicle {
  id: string;
  name: string;
  kind: VehicleKind;
  biome: BiomeId;
  x: number;
  z: number;
  rotationY: number;
  fuel: number;
  maxFuel: number;
  durability: number;
  maxDurability: number;
  engineHealth: number;
  locked: boolean;
  hotwired: boolean;
  ownedByPlayer: boolean;
  color: string;
  speed: number;
  headlightsOn: boolean;
  repairDifficulty: number; // 1 = standard, 5 = tank
}

export type ZombieKind =
  | 'walker'
  | 'hospital_hazmat'
  | 'military_armored'
  | 'forest_stalker'
  | 'desert_burnt'
  | 'medieval_risen'
  | 'boss_abomination';

export interface ZombieEntity {
  id: string;
  name: string;
  kind: ZombieKind;
  biome: BiomeId;
  x: number;
  y: number;
  z: number;
  rotationY: number;
  hp: number;
  maxHp: number;
  damage: number;
  speed: number;
  state: 'wander' | 'investigate' | 'pursue' | 'attack' | 'flank' | 'stunned' | 'dead';
  alertedBy?: string;
  targetX: number;
  targetZ: number;
  adaptedGuard: number; // enemy learning: increases defense after repeated identical attacks
  flankSign: 1 | -1;
  ragdollTime: number;
  attackCooldown: number;
  isBoss?: boolean;
}

export type FactionId = 'wardens' | 'vanguard' | 'syndicate' | 'scholars' | 'secret_order';

export interface NpcMemoryEntry {
  summary: string;
  day: number;
  impact: number;
}

export interface WorldNpc {
  id: string;
  name: string;
  role: string;
  gender: BodyGender;
  biome: BiomeId;
  faction: FactionId;
  hidden?: boolean;
  discovered: boolean;
  x: number;
  z: number;
  rotationY: number;
  personality: string;
  goal: string;
  activity: 'patrol' | 'scavenge' | 'guard' | 'trade' | 'camp';
  trust: number; // 0 to 100
  friendship: number; // 0 to 100
  romance: number; // 0 to 100
  memories: NpcMemoryEntry[];
  jacketColor: string;
  hairColor: string;
  skinTone: string;
  homeBuildingId?: string;
  questId?: string;
}

export interface StoryQuest {
  id: string;
  title: string;
  kind: 'main' | 'side' | 'hidden' | 'detective' | 'bounty' | 'personal' | 'rescue' | 'treasure';
  genre: StoryGenre | 'both';
  giverNpcId?: string;
  description: string;
  objective: string;
  targetX?: number;
  targetZ?: number;
  radius?: number;
  timeLimitDay?: number;
  completed: boolean;
  failed: boolean;
  rewardCoins: number;
  rewardItemId?: string;
  branchChoice?: string;
}

export interface EconomyState {
  coins: number;
  bountyHeat: number; // 0 to 100 law enforcement heat
  ownedBusinesses: string[]; // building IDs
  factionRep: Record<FactionId, number>;
  territorialControl: Record<BiomeId, FactionId | 'contested' | 'player'>;
  rumors: string[];
}

export interface WorldTimeState {
  inGameSeconds: number; // 0..86400 per day
  day: number; // starts at 1
  season: SeasonType;
  weather: WeatherType;
  weatherTimer: number;
  respawnsToday: number; // strictly capped at 10 per in-game day!
  lastWaterReplenishDay: number;
}

export interface PlayerRuntimeState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rotationY: number;
  stance: 'stand' | 'crouch' | 'jump' | 'swim' | 'climb' | 'drive';
  sprinting: boolean;
  binocularsActive: boolean;
  flashlightOn: boolean;
  lockedTargetId: string | null;
  activeVehicleId: string | null;
  insideBuildingId: string | null;
  campPos: { x: number; z: number } | null;
  attackAnimTime: number;
  attackDir: number;
  hitFlash: number;
}

export interface ExploredTileRecord {
  [tileKey: string]: boolean;
}

export interface NightFallWorldState {
  version: string;
  slotId: string;
  savedAt: number;
  genre: StoryGenre;
  difficulty: DifficultyMode;
  character: CharacterCustomization;
  player: PlayerRuntimeState;
  survival: SurvivalState;
  skills: Record<SkillId, SkillSpec>;
  inventory: GameItem[];
  equippedWeaponId: string | null;
  equippedArmorId: string | null;
  equippedSpellId: string | null;
  time: WorldTimeState;
  economy: EconomyState;
  exploredTiles: ExploredTileRecord;
  buildings: WorldBuilding[];
  vehicles: WorldVehicle[];
  zombies: ZombieEntity[];
  npcs: WorldNpc[];
  quests: StoryQuest[];
  storyDecisions: Record<string, string>;
  unlockedEndings: string[];
  thumbnailDataUrl?: string;
  checksum?: string;
}

export interface SaveSlotSummary {
  slotId: string;
  characterName: string;
  genre: StoryGenre;
  difficulty: DifficultyMode;
  day: number;
  biome: BiomeId;
  hp: number;
  savedAt: number;
  thumbnailDataUrl?: string;
  corrupted?: boolean;
}

export interface DiagnosticLogEntry {
  id: string;
  timestamp: string;
  category: 'startup' | 'graphics' | 'update' | 'performance' | 'crash' | 'gameplay';
  level: 'info' | 'warn' | 'error';
  message: string;
}

export interface LiveTelemetry {
  fps: number;
  frameTimeMs: number;
  ramUsedMb: number | null;
  ramLimitMb: number | null;
  cpuCores: number;
  cpuLoadEstimatePct: number;
  gpuRenderer: string;
  drawCalls: number;
  triangles: number;
  activeChunks: number;
  activeZombies: number;
  isSoftwareGl: boolean;
}
