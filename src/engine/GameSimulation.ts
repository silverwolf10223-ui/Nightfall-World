import {
  BIOME_LABELS,
  DIFFICULTY_INFO,
  FACTIONS,
  getBiomeAt,
  IN_GAME_TIME_SCALE,
  ITEM_CATALOG,
  makeItem,
  MAX_ZOMBIE_RESPAWNS_PER_DAY,
  spawnZombieForBiome,
} from '../data/worldCatalog';
import {
  BodyPart,
  GameItem,
  NightFallWorldState,
  SeasonType,
  SkillId,
  WeatherType,
  WorldBuilding,
  WorldNpc,
  WorldVehicle,
  ZombieEntity,
} from '../types/game';
import { diagnostics } from './DiagnosticsLogger';
import { ProceduralAssets } from './ProceduralAssets';

export interface InputState {
  moveX: number; // -1..1 screen/joy X
  moveY: number; // -1..1 screen/joy Y (positive = forward / up)
  sprint: boolean;
  crouch: boolean;
  jump: boolean;
}

export interface HudNotification {
  id: string;
  text: string;
  tone: 'info' | 'warn' | 'combat' | 'loot';
}

export interface NpcDialogueChoice {
  id: string;
  label: string;
  skillCheck?: { skill: SkillId; dc: number };
  trustDelta?: number;
  friendDelta?: number;
  romanceDelta?: number;
  repDelta?: number;
  coinCost?: number;
  coinReward?: number;
  grantItemId?: string;
  completeQuestId?: string;
  memoryNote?: string;
  replyText: string;
  decisionKey?: string;
  decisionVal?: string;
}

export interface NpcDialogueScene {
  npc: WorldNpc;
  greeting: string;
  contextLine: string;
  choices: NpcDialogueChoice[];
}

export class GameSimulation {
  private assets: ProceduralAssets;
  private onNotify: (msg: string, tone?: HudNotification['tone']) => void;
  private respawnCheckAccum = 0;
  private weatherRollAccum = 0;
  private autoSaveAccum = 0;
  private onAutoSave: ((state: NightFallWorldState) => void) | null = null;

  constructor(
    assets: ProceduralAssets,
    onNotify: (msg: string, tone?: HudNotification['tone']) => void,
    onAutoSave?: (state: NightFallWorldState) => void
  ) {
    this.assets = assets;
    this.onNotify = onNotify;
    this.onAutoSave = onAutoSave || null;
  }

  step(state: NightFallWorldState, dt: number, input: InputState, cameraYaw: number): NightFallWorldState {
    if (state.survival.hp <= 0) return state;

    const p = state.player;
    const diff = DIFFICULTY_INFO[state.difficulty];

    if (p.attackAnimTime > 0) p.attackAnimTime = Math.max(0, p.attackAnimTime - dt);
    if (p.hitFlash > 0) p.hitFlash = Math.max(0, p.hitFlash - dt);

    // 1. In-Game Time (2.5 real-world hours = 1 in-game day)
    state.time.inGameSeconds += dt * IN_GAME_TIME_SCALE;
    if (state.time.inGameSeconds >= 86400) {
      state.time.inGameSeconds -= 86400;
      state.time.day += 1;
      state.time.respawnsToday = 0; // Reset daily zombie respawn cap (max 10/day)

      // Season progression every 15 days
      const seasons: SeasonType[] = ['spring', 'summer', 'autumn', 'winter'];
      state.time.season = seasons[Math.floor((state.time.day - 1) / 15) % 4];

      // Weekly pit-stop water replenishment (every 7 days)
      if (state.time.day - state.time.lastWaterReplenishDay >= 7) {
        state.time.lastWaterReplenishDay = state.time.day;
        for (const b of state.buildings) {
          if (b.kind === 'pit_stop') {
            b.waterReserve = 120;
          }
        }
        this.onNotify('Weekly roadside pit-stop water cisterns replenished.', 'info');
      }
      // Owned business daily income
      if (state.economy.ownedBusinesses.length > 0) {
        const profit = state.economy.ownedBusinesses.length * 45;
        state.economy.coins += profit;
        this.onNotify(`Business revenue collected: +${profit} coins.`, 'loot');
      }
    }

    // Dynamic Weather cycle
    this.weatherRollAccum += dt;
    if (this.weatherRollAccum >= 45) {
      this.weatherRollAccum = 0;
      const pool: WeatherType[] =
        state.time.season === 'winter'
          ? ['clear', 'overcast', 'fog', 'snow', 'snow']
          : state.time.season === 'autumn'
          ? ['clear', 'overcast', 'fog', 'rain', 'storm']
          : ['clear', 'clear', 'overcast', 'rain', 'fog'];
      const nextWeather = pool[Math.floor(Math.random() * pool.length)];
      if (nextWeather !== state.time.weather) {
        state.time.weather = nextWeather;
        this.onNotify(`Weather shifting to ${nextWeather}.`, 'info');
      }
    }

    // 2. Movement (Camera-relative, backward movement fixed!)
    if (p.stance === 'drive' && p.activeVehicleId) {
      this.stepVehicleDriving(state, dt, input);
    } else {
      this.stepPlayerFoot(state, dt, input, cameraYaw, diff.needsMult);
    }

    // 3. Building Interior & Unexplored Room Detection + Persistent Exploration
    const prevBuilding = p.insideBuildingId;
    let nowBuilding: WorldBuilding | null = null;
    for (const b of state.buildings) {
      const dx = p.x - b.x;
      const dz = p.z - b.z;
      const cos = Math.cos(-b.rotationY);
      const sin = Math.sin(-b.rotationY);
      const lx = dx * cos - dz * sin;
      const lz = dx * sin + dz * cos;
      if (Math.abs(lx) < b.width * 0.48 && Math.abs(lz) < b.depth * 0.48) {
        nowBuilding = b;
        // Reveal whichever interior room the player steps into
        for (const r of b.rooms) {
          if (!r.explored && Math.abs(lx - r.offsetX) < r.width * 0.6 && Math.abs(lz - r.offsetZ) < r.depth * 0.6) {
            r.explored = true;
            this.onNotify(`Explored interior: ${b.name} — ${r.name}`, 'info');
          }
        }
        break;
      }
    }
    p.insideBuildingId = nowBuilding ? nowBuilding.id : null;
    if (nowBuilding && prevBuilding !== nowBuilding.id) {
      this.onNotify(`Entered ${nowBuilding.name}. Outdoor fog cleared.`, 'info');
    }

    // Mark 12m map tile explored permanently (map fog of war)
    const tx = Math.round(p.x / 12);
    const tz = Math.round(p.z / 12);
    state.exploredTiles[`${tx},${tz}`] = true;

    // 4. Survival Needs & Injuries
    this.stepSurvival(state, dt, diff.needsMult);

    // 5. Zombie AI, Pursuit, Flanking, Breaching & Capped Daily Respawns
    this.stepZombies(state, dt, diff.damageMult);

    // 6. Independent NPCs (activities, discovery, patrols)
    this.stepNpcs(state, dt);

    // 7. Quest location / time-limit checks
    this.stepQuests(state);

    // 8. Periodic Autosave (every 35s)
    this.autoSaveAccum += dt;
    if (this.autoSaveAccum >= 35) {
      this.autoSaveAccum = 0;
      this.onAutoSave?.(state);
    }

    return state;
  }

  private stepPlayerFoot(
    state: NightFallWorldState,
    dt: number,
    input: InputState,
    cameraYaw: number,
    needsMult: number
  ) {
    const p = state.player;
    const survivalLvl = state.skills.survival.level;
    const hasLegFracture = state.survival.injuries.some((i) => i.part === 'leg' && !i.splinted);

    const distToLake = Math.hypot(p.x - -112, p.z - 16);
    const inWater = distToLake < 21.5;

    if (inWater) {
      p.stance = 'swim';
      // Underwater oxygen drain if holding crouch while swimming (dive!)
      if (input.crouch) {
        state.survival.oxygen = Math.max(0, state.survival.oxygen - dt * (11 - survivalLvl * 0.6));
        p.y = -0.55;
        if (state.survival.oxygen <= 0) {
          state.survival.hp = Math.max(0, state.survival.hp - dt * 8);
        }
      } else {
        state.survival.oxygen = Math.min(100, state.survival.oxygen + dt * 24);
        p.y = -0.15;
      }
    } else {
      state.survival.oxygen = Math.min(100, state.survival.oxygen + dt * 35);
      if (input.jump && p.y <= 0.02 && state.survival.stamina > 12) {
        p.vy = 6.2;
        state.survival.stamina -= 10;
        p.stance = 'jump';
      }
      if (p.y > 0 || p.vy > 0) {
        p.vy -= 18 * dt;
        p.y += p.vy * dt;
        if (p.y <= 0) {
          p.y = 0;
          p.vy = 0;
          p.stance = input.crouch ? 'crouch' : 'stand';
        }
      } else {
        p.stance = input.crouch ? 'crouch' : 'stand';
      }
    }

    // Camera-relative movement basis (guaranteed accurate forward/backward!)
    const forwardX = -Math.sin(cameraYaw);
    const forwardZ = -Math.cos(cameraYaw);
    const rightX = Math.cos(cameraYaw);
    const rightZ = -Math.sin(cameraYaw);

    let dirX = rightX * input.moveX + forwardX * input.moveY;
    let dirZ = rightZ * input.moveX + forwardZ * input.moveY;
    const mag = Math.hypot(dirX, dirZ);

    const canSprint = input.sprint && !input.crouch && state.survival.stamina > 6 && !hasLegFracture;
    p.sprinting = canSprint && mag > 0.1;

    let maxSpeed = inWater ? 3.2 : input.crouch ? 2.8 : p.sprinting ? 8.8 : 5.4;
    if (hasLegFracture) maxSpeed *= 0.58;
    if (state.survival.fatigue > 85) maxSpeed *= 0.78;

    if (mag > 0.05) {
      dirX /= mag;
      dirZ /= mag;
      const targetVx = dirX * maxSpeed;
      const targetVz = dirZ * maxSpeed;
      p.vx = p.vx + (targetVx - p.vx) * Math.min(1, dt * 11);
      p.vz = p.vz + (targetVz - p.vz) * Math.min(1, dt * 11);

      const targetAngle = Math.atan2(p.vx, p.vz);
      let diffA = targetAngle - p.rotationY;
      while (diffA > Math.PI) diffA -= Math.PI * 2;
      while (diffA < -Math.PI) diffA += Math.PI * 2;
      p.rotationY += diffA * Math.min(1, dt * 12);

      if (p.sprinting) {
        state.survival.stamina = Math.max(0, state.survival.stamina - dt * 13 * needsMult);
      }
    } else {
      p.vx *= Math.max(0, 1 - dt * 12);
      p.vz *= Math.max(0, 1 - dt * 12);
      state.survival.stamina = Math.min(state.survival.maxStamina, state.survival.stamina + dt * 15);
    }

    const nextX = Math.max(-245, Math.min(245, p.x + p.vx * dt));
    const nextZ = Math.max(-245, Math.min(245, p.z + p.vz * dt));

    // Wall collision with open doorway pass-through!
    if (!this.collidesWithBuildingWalls(state, nextX, p.z)) p.x = nextX;
    if (!this.collidesWithBuildingWalls(state, p.x, nextZ)) p.z = nextZ;
  }

  private collidesWithBuildingWalls(state: NightFallWorldState, wx: number, wz: number): boolean {
    for (const b of state.buildings) {
      const dx = wx - b.x;
      const dz = wz - b.z;
      const cos = Math.cos(-b.rotationY);
      const sin = Math.sin(-b.rotationY);
      const lx = dx * cos - dz * sin;
      const lz = dx * sin + dz * cos;
      const hw = b.width / 2;
      const hd = b.depth / 2;
      const pad = 0.45;
      if (Math.abs(lx) < hw + pad && Math.abs(lz) < hd + pad) {
        // Check perimeter wall band
        const nearBack = Math.abs(lz + hd) < pad;
        const nearLeft = Math.abs(lx + hw) < pad;
        const nearRight = Math.abs(lx - hw) < pad;
        const nearFront = Math.abs(lz - hd) < pad;
        if (nearBack || nearLeft || nearRight) return true;
        if (nearFront) {
          // Doorway in center front wall (-1.3..1.3)
          if (Math.abs(lx) > 1.25) return true;
          const d = b.doors[0];
          if (d && (!d.isOpen || d.barricadeHp > 0)) return true;
        }
      }
    }
    return false;
  }

  private stepVehicleDriving(state: NightFallWorldState, dt: number, input: InputState) {
    const p = state.player;
    const v = state.vehicles.find((veh) => veh.id === p.activeVehicleId);
    if (!v) {
      p.stance = 'stand';
      p.activeVehicleId = null;
      return;
    }

    const hasFuel = v.fuel > 0 && v.engineHealth > 10 && v.durability > 5;
    const accel = hasFuel ? (v.kind === 'tank' ? 8.5 : 15.5) : 0;
    const maxSpd = v.kind === 'tank' ? 11.5 : v.kind === 'box_truck' ? 15 : 21;

    if (Math.abs(input.moveY) > 0.08 && hasFuel) {
      v.speed += input.moveY * accel * dt;
      v.fuel = Math.max(0, v.fuel - dt * (v.kind === 'tank' ? 1.4 : 0.48));
    } else {
      v.speed *= Math.max(0, 1 - dt * 2.8);
    }
    v.speed = Math.max(-maxSpd * 0.45, Math.min(maxSpd, v.speed));

    if (Math.abs(v.speed) > 0.4) {
      const turnRate = v.kind === 'tank' ? 1.3 : 2.1;
      v.rotationY -= input.moveX * turnRate * Math.sign(v.speed) * dt;
    }

    const vx = Math.sin(v.rotationY) * v.speed;
    const vz = Math.cos(v.rotationY) * v.speed;
    const nx = Math.max(-240, Math.min(240, v.x + vx * dt));
    const nz = Math.max(-240, Math.min(240, v.z + vz * dt));

    if (!this.collidesWithBuildingWalls(state, nx, nz)) {
      v.x = nx;
      v.z = nz;
    } else {
      if (Math.abs(v.speed) > 4) {
        const dmg = Math.round(Math.abs(v.speed) * 1.4);
        v.durability = Math.max(0, v.durability - dmg);
        v.engineHealth = Math.max(0, v.engineHealth - dmg * 0.6);
        this.assets.playSound('hit');
      }
      v.speed = 0;
    }

    // Ram zombies with vehicle physics
    if (Math.abs(v.speed) > 4.5) {
      for (const z of state.zombies) {
        if (z.state === 'dead') continue;
        if (Math.hypot(z.x - v.x, z.z - v.z) < 2.2) {
          const ramDmg = v.kind === 'tank' ? 160 : 55;
          z.hp = Math.max(0, z.hp - ramDmg);
          z.ragdollTime = 1.6;
          z.x += Math.sin(v.rotationY) * 2.2;
          z.z += Math.cos(v.rotationY) * 2.2;
          if (z.hp <= 0) z.state = 'dead';
          v.durability = Math.max(0, v.durability - (v.kind === 'tank' ? 1 : 4));
          this.assets.playSound('hit');
        }
      }
    }

    p.x = v.x;
    p.z = v.z;
    p.rotationY = v.rotationY;
  }

  private stepSurvival(state: NightFallWorldState, dt: number, needsMult: number) {
    const s = state.survival;
    const inside = Boolean(state.player.insideBuildingId);

    s.hunger = Math.max(0, s.hunger - dt * 0.14 * needsMult);
    s.thirst = Math.max(0, s.thirst - dt * 0.21 * needsMult);
    s.fatigue = Math.min(100, s.fatigue + dt * 0.08 * needsMult);
    s.mana = Math.min(s.maxMana, s.mana + dt * 1.4);

    if (!inside && (state.time.weather === 'rain' || state.time.weather === 'storm')) {
      s.wetness = Math.min(100, s.wetness + dt * 2.4);
    } else {
      s.wetness = Math.max(0, s.wetness - dt * (state.player.campPos ? 6 : 1.5));
    }

    if (s.hunger <= 0 || s.thirst <= 0) {
      s.hp = Math.max(0, s.hp - dt * 1.5);
    }
    for (const inj of s.injuries) {
      if (!inj.bandaged && inj.type === 'laceration') {
        s.hp = Math.max(0, s.hp - dt * 0.7);
      }
    }
  }

  private stepZombies(state: NightFallWorldState, dt: number, dmgMult: number) {
    const p = state.player;
    const sneakFactor = p.stance === 'crouch' ? 0.52 : p.sprinting ? 1.55 : 1.0;
    const weatherSight = state.time.weather === 'fog' ? 0.65 : 1.0;

    for (const z of state.zombies) {
      if (z.state === 'dead') continue;
      if (z.ragdollTime > 0) {
        z.ragdollTime = Math.max(0, z.ragdollTime - dt);
        continue;
      }
      if (z.attackCooldown > 0) z.attackCooldown = Math.max(0, z.attackCooldown - dt);

      const dx = p.x - z.x;
      const dz = p.z - z.z;
      const dist = Math.hypot(dx, dz);
      const detectRange = (z.isBoss ? 28 : 19) * sneakFactor * weatherSight;

      if (dist < detectRange && p.stance !== 'swim') {
        z.state = z.adaptedGuard > 2 ? 'flank' : 'pursue';
        z.targetX = p.x;
        z.targetZ = p.z;
      } else if (z.state === 'pursue' && dist > detectRange * 1.45) {
        z.state = 'wander';
      }

      if (z.state === 'pursue' || z.state === 'flank') {
        let dirX = dx / Math.max(0.01, dist);
        let dirZ = dz / Math.max(0.01, dist);
        if (z.state === 'flank' && dist > 2.2) {
          // Enemy learning / flank maneuver
          dirX += -dirZ * 0.45 * z.flankSign;
          dirZ += dirX * 0.45 * z.flankSign;
          const m = Math.hypot(dirX, dirZ);
          dirX /= m;
          dirZ /= m;
        }

        if (dist > 1.55) {
          const nx = z.x + dirX * z.speed * dt;
          const nz = z.z + dirZ * z.speed * dt;
          // Check building entry: zombies can enter unsecured/breached buildings, NOT secured/barricaded ones!
          const blockedByBuilding = this.zombieBlockedBySecuredBuilding(state, nx, nz);
          if (!blockedByBuilding) {
            z.x = nx;
            z.z = nz;
          }
          z.rotationY = Math.atan2(dirX, dirZ);
        } else if (z.attackCooldown <= 0 && p.stance !== 'drive') {
          z.attackCooldown = z.isBoss ? 1.5 : 1.25;
          const armorItem = state.inventory.find((i) => i.id === state.equippedArmorId);
          const armorDef = armorItem?.armor || 0;
          const rawDmg = z.damage * dmgMult;
          const finalDmg = Math.max(3, Math.round(rawDmg * (100 / (100 + armorDef))));
          state.survival.hp = Math.max(0, state.survival.hp - finalDmg);
          p.hitFlash = 0.25;
          this.assets.playSound('hit');

          if (Math.random() < 0.2 && state.survival.injuries.length < 3) {
            const parts: BodyPart[] = ['arm', 'leg', 'torso'];
            const part = parts[Math.floor(Math.random() * parts.length)];
            state.survival.injuries.push({
              id: `inj-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
              part,
              type: Math.random() > 0.65 ? 'fracture' : 'laceration',
              severity: 35,
              bandaged: false,
              splinted: false,
            });
            this.onNotify(`Sustained ${part} injury! Treat in Survival/Inventory.`, 'warn');
          }
        }
      } else {
        // Slow organic wander
        const wDist = Math.hypot(z.targetX - z.x, z.targetZ - z.z);
        if (wDist < 1.5 || Math.random() < 0.008) {
          z.targetX = z.x + (Math.random() - 0.5) * 18;
          z.targetZ = z.z + (Math.random() - 0.5) * 18;
        } else {
          const ux = (z.targetX - z.x) / wDist;
          const uz = (z.targetZ - z.z) / wDist;
          const nx = z.x + ux * 1.1 * dt;
          const nz = z.z + uz * 1.1 * dt;
          if (!this.zombieBlockedBySecuredBuilding(state, nx, nz)) {
            z.x = nx;
            z.z = nz;
            z.rotationY = Math.atan2(ux, uz);
          }
        }
      }
    }

    // Strict max 10 zombie respawns per in-game day, NEVER inside secured buildings!
    this.respawnCheckAccum += dt;
    if (this.respawnCheckAccum >= 22) {
      this.respawnCheckAccum = 0;
      const aliveCount = state.zombies.filter((z) => z.state !== 'dead').length;
      if (aliveCount < 14 && state.time.respawnsToday < MAX_ZOMBIE_RESPAWNS_PER_DAY) {
        const angle = Math.random() * Math.PI * 2;
        const dist = 34 + Math.random() * 28;
        const sx = Math.max(-210, Math.min(210, p.x + Math.cos(angle) * dist));
        const sz = Math.max(-210, Math.min(210, p.z + Math.sin(angle) * dist));
        if (!this.zombieBlockedBySecuredBuilding(state, sx, sz)) {
          const biome = getBiomeAt(sx, sz, state.genre);
          state.zombies.push(spawnZombieForBiome(biome, sx, sz, false, state.genre));
          state.time.respawnsToday += 1;
        }
      }
    }
  }

  private zombieBlockedBySecuredBuilding(state: NightFallWorldState, x: number, z: number): boolean {
    for (const b of state.buildings) {
      const inside = Math.abs(x - b.x) < b.width * 0.52 && Math.abs(z - b.z) < b.depth * 0.52;
      if (inside) {
        const door = b.doors[0];
        if (b.secured || (door && (door.barricadeHp > 0 || door.isLocked))) {
          return true;
        }
      }
    }
    return false;
  }

  private stepNpcs(state: NightFallWorldState, dt: number) {
    for (const n of state.npcs) {
      const dist = Math.hypot(n.x - state.player.x, n.z - state.player.z);
      if (!n.discovered && dist < 16) {
        n.discovered = true;
        this.onNotify(`Discovered NPC: ${n.name} (${n.role})`, 'info');
      }
      if (n.activity === 'patrol') {
        n.rotationY += dt * 0.22;
        n.x += Math.sin(n.rotationY) * 1.1 * dt;
        n.z += Math.cos(n.rotationY) * 1.1 * dt;
      } else if (dist < 8) {
        n.rotationY = Math.atan2(state.player.x - n.x, state.player.z - n.z);
      }
    }
  }

  private stepQuests(state: NightFallWorldState) {
    for (const q of state.quests) {
      if (q.completed || q.failed) continue;
      if (q.timeLimitDay && state.time.day > q.timeLimitDay) {
        q.failed = true;
        this.onNotify(`Timed mission expired: ${q.title}`, 'warn');
        continue;
      }
      if (q.targetX !== undefined && q.targetZ !== undefined && q.radius) {
        const dist = Math.hypot(state.player.x - q.targetX, state.player.z - q.targetZ);
        if (q.id === 'q-boss-siege') {
          const bossAlive = state.zombies.some((z) => z.isBoss && z.state !== 'dead');
          if (!bossAlive) this.completeQuest(state, q.id);
        } else if (q.id === 'q-hidden-lake') {
          if (dist < 7 && state.player.stance === 'swim' && state.player.y < -0.3) {
            this.completeQuest(state, q.id);
          }
        } else if (dist < q.radius && (q.kind === 'main' || q.kind === 'detective')) {
          this.completeQuest(state, q.id);
        }
      }
    }
  }

  completeQuest(state: NightFallWorldState, questId: string) {
    const q = state.quests.find((x) => x.id === questId);
    if (!q || q.completed) return;
    q.completed = true;
    state.economy.coins += q.rewardCoins;
    if (q.rewardItemId) {
      this.addItemToInventory(state, makeItem(q.rewardItemId, 1));
    }
    this.grantSkillXp(state, 'arcanaSpeech', 65);
    this.assets.playSound('pickup');
    this.onNotify(`Mission Completed: ${q.title} (+${q.rewardCoins} coins)`, 'loot');
  }

  // Immediate attack — ZERO no-enemy popups!
  performAttack(state: NightFallWorldState, useSpell = false) {
    const p = state.player;
    if (p.attackAnimTime > 0.05 || p.stance === 'drive') return;

    const equippedWeapon =
      state.inventory.find((i) => i.id === state.equippedWeaponId) ||
      state.inventory.find((i) => i.category === 'weapon' || i.category === 'ranged' || i.category === 'legendary');

    const spell = useSpell
      ? state.inventory.find((i) => i.id === state.equippedSpellId || i.category === 'spell')
      : null;

    if (useSpell && spell) {
      const manaCost = spell.manaCost || 18;
      if (state.survival.mana < manaCost) {
        this.onNotify('Insufficient mana for spell.', 'warn');
        return;
      }
      state.survival.mana -= manaCost;
      p.attackAnimTime = 0.28;
      this.assets.playSound('spell');
      if (spell.healAmount) {
        state.survival.hp = Math.min(state.survival.maxHp, state.survival.hp + spell.healAmount);
        this.onNotify(`${spell.name} restored ${spell.healAmount} HP.`, 'info');
        return;
      }
    } else {
      const stamCost = equippedWeapon?.staminaCost || 6;
      if (state.survival.stamina < stamCost) return;
      state.survival.stamina -= stamCost;
      p.attackAnimTime = 0.28;

      if (equippedWeapon?.category === 'ranged' && equippedWeapon.id !== 'yew_longbow') {
        const ammo = state.inventory.find((i) => i.id === 'ammo_pack' && i.qty > 0);
        if (!ammo) {
          this.assets.playSound('swing');
          this.onNotify('Out of ammunition — melee fallback.', 'warn');
        } else {
          ammo.qty -= 1;
          if (ammo.qty <= 0) state.inventory = state.inventory.filter((i) => i.qty > 0);
          this.assets.playSound('gun');
          // Gunshot attracts nearby zombies
          for (const z of state.zombies) {
            if (z.state !== 'dead' && Math.hypot(z.x - p.x, z.z - p.z) < 44) {
              z.state = 'pursue';
              z.targetX = p.x;
              z.targetZ = p.z;
            }
          }
        }
      } else {
        this.assets.playSound('swing');
      }
    }

    const activeWeapon = spell || equippedWeapon;
    const range = activeWeapon?.range || 2.6;
    const baseDmg = activeWeapon?.damage || 16;

    // Pick closest enemy in directional cone (or locked target)
    let hitTarget: ZombieEntity | null = null;
    if (p.lockedTargetId) {
      const locked = state.zombies.find((z) => z.id === p.lockedTargetId && z.state !== 'dead');
      if (locked && Math.hypot(locked.x - p.x, locked.z - p.z) <= range + 0.8) {
        hitTarget = locked;
      }
    }

    if (!hitTarget) {
      const faceX = Math.sin(p.rotationY);
      const faceZ = Math.cos(p.rotationY);
      let bestDist = range + 0.6;
      for (const z of state.zombies) {
        if (z.state === 'dead') continue;
        const dx = z.x - p.x;
        const dz = z.z - p.z;
        const d = Math.hypot(dx, dz);
        if (d <= bestDist) {
          const dot = d < 0.4 ? 1 : (dx / d) * faceX + (dz / d) * faceZ;
          if (dot > 0.25) {
            bestDist = d;
            hitTarget = z;
          }
        }
      }
    }

    if (!hitTarget) return; // Clean swing/shot with ZERO annoying no-enemy popup!

    // Body-specific hit location & skill roll
    const isRanged = activeWeapon?.category === 'ranged' || useSpell;
    const skillId: SkillId = useSpell ? 'arcanaSpeech' : isRanged ? 'marksmanship' : 'combat';
    const skillLvl = state.skills[skillId].level;
    const stealthLvl = state.skills.stealth.level;

    const isStealthStrike = p.stance === 'crouch' && hitTarget.state === 'wander';
    const hitRoll = Math.random() + skillLvl * 0.05;
    const hitPart: BodyPart = hitRoll > 0.88 ? 'head' : hitRoll > 0.45 ? 'torso' : hitRoll > 0.22 ? 'arm' : 'leg';
    const partMult = hitPart === 'head' ? 1.85 : hitPart === 'leg' ? 0.9 : 1.0;
    const stealthMult = isStealthStrike ? 2.6 + stealthLvl * 0.15 : 1.0;
    const adaptPenalty = Math.max(0.65, 1 - hitTarget.adaptedGuard * 0.08);

    const dmg = Math.round(baseDmg * (1 + (skillLvl - 1) * 0.12) * partMult * stealthMult * adaptPenalty);
    hitTarget.hp = Math.max(0, hitTarget.hp - dmg);
    hitTarget.adaptedGuard = Math.min(4, hitTarget.adaptedGuard + 1);
    hitTarget.state = 'pursue';

    if (hitPart === 'leg') hitTarget.speed = Math.max(1.4, hitTarget.speed * 0.72);
    // Knockback physics
    const kDist = Math.hypot(hitTarget.x - p.x, hitTarget.z - p.z) || 1;
    hitTarget.x += ((hitTarget.x - p.x) / kDist) * 0.9;
    hitTarget.z += ((hitTarget.z - p.z) / kDist) * 0.9;

    // Weapon durability wear
    if (equippedWeapon && equippedWeapon.durability !== undefined) {
      equippedWeapon.durability = Math.max(0, equippedWeapon.durability - 1);
    }

    this.assets.playSound('hit');
    this.grantSkillXp(state, skillId, isStealthStrike ? 35 : 18);

    if (hitTarget.hp <= 0) {
      hitTarget.state = 'dead';
      hitTarget.ragdollTime = 4.0;
      const rewardCoins = hitTarget.isBoss ? 240 : 18;
      state.economy.coins += rewardCoins;
      if (p.lockedTargetId === hitTarget.id) p.lockedTargetId = null;
      this.onNotify(
        `${isStealthStrike ? 'Stealth takedown' : 'Defeated'} ${hitTarget.name} (${hitPart} hit · ${dmg} dmg, +${rewardCoins} coins)`,
        'combat'
      );
      if (hitTarget.isBoss) {
        this.completeQuest(state, 'q-boss-siege');
      }
    } else {
      this.onNotify(
        `${isStealthStrike ? 'Stealth ' : ''}${hitPart.toUpperCase()} strike: ${dmg} dmg (${hitTarget.hp}/${hitTarget.maxHp})`,
        'combat'
      );
    }
  }

  lockNearestTarget(state: NightFallWorldState) {
    const p = state.player;
    if (p.lockedTargetId) {
      p.lockedTargetId = null;
      return;
    }
    let best: ZombieEntity | null = null;
    let bestDist = 36;
    for (const z of state.zombies) {
      if (z.state === 'dead') continue;
      const d = Math.hypot(z.x - p.x, z.z - p.z);
      if (d < bestDist) {
        bestDist = d;
        best = z;
      }
    }
    p.lockedTargetId = best ? best.id : null;
  }

  interactNearest(
    state: NightFallWorldState,
    openNpcDialogue: (npc: WorldNpc) => void
  ) {
    const p = state.player;

    // If driving, exit vehicle
    if (p.stance === 'drive' && p.activeVehicleId) {
      const v = state.vehicles.find((x) => x.id === p.activeVehicleId);
      p.stance = 'stand';
      p.activeVehicleId = null;
      if (v) {
        v.speed = 0;
        p.x = v.x + Math.cos(v.rotationY) * 2.4;
        p.z = v.z - Math.sin(v.rotationY) * 2.4;
      }
      this.onNotify('Exited vehicle.', 'info');
      return;
    }

    // 1. Nearby NPC?
    for (const n of state.npcs) {
      if (Math.hypot(n.x - p.x, n.z - p.z) < 4.5) {
        openNpcDialogue(n);
        return;
      }
    }

    // 2. Nearby Loot Container?
    for (const b of state.buildings) {
      for (const c of b.containers) {
        if (!c.looted && Math.hypot(c.worldX - p.x, c.worldZ - p.z) < 3.5) {
          c.looted = true;
          for (const it of c.items) {
            this.addItemToInventory(state, { ...it });
          }
          this.assets.playSound('pickup');
          this.grantSkillXp(state, 'survival', 20);
          this.onNotify(`Looted ${c.name}: ${c.items.map((i) => `${i.name} x${i.qty}`).join(', ')}`, 'loot');
          if (b.id === 'bldg-greyhaven-hospital') this.completeQuest(state, 'q-hospital-insulin');
          if (b.id === 'bldg-mail-center') this.completeQuest(state, 'q-detective-annex');
          return;
        }
      }
    }

    // 3. Nearby Door?
    for (const b of state.buildings) {
      const d = b.doors[0];
      if (d && Math.hypot(d.worldX - p.x, d.worldZ - p.z) < 3.6) {
        if (d.barricadeHp > 0) {
          d.barricadeHp = 0;
          this.onNotify(`Cleared barricade on ${b.name}.`, 'info');
          return;
        }
        if (d.isLocked) {
          const canPick = state.skills.stealth.level >= 2 || state.inventory.some((i) => i.id === 'crowbar');
          if (canPick) {
            d.isLocked = false;
            d.isOpen = true;
            this.assets.playSound('door');
            this.onNotify(`Unlocked & opened ${b.name}.`, 'info');
          } else {
            this.onNotify(`${b.name} is locked. Need Crowbar or Stealth Lv 2.`, 'warn');
          }
          return;
        }
        d.isOpen = !d.isOpen;
        this.assets.playSound('door');
        return;
      }
    }

    // 4. Nearby Vehicle?
    for (const v of state.vehicles) {
      if (Math.hypot(v.x - p.x, v.z - p.z) < 4.5) {
        if (v.locked && !v.hotwired && !v.ownedByPlayer) {
          // Hotwire / vehicle theft attempt
          v.locked = false;
          v.hotwired = true;
          state.economy.bountyHeat = Math.min(100, state.economy.bountyHeat + 15);
          this.grantSkillXp(state, 'mechanics', 25);
          this.onNotify(`Hotwired ${v.name}! Law heat +15.`, 'warn');
        }
        p.activeVehicleId = v.id;
        p.stance = 'drive';
        this.onNotify(`Entered ${v.name} (Fuel ${Math.round(v.fuel)}/${v.maxFuel}L · Hull ${Math.round(v.durability)}%)`, 'info');
        return;
      }
    }

    // 5. Gas Station / Pit Stop refueling or water?
    for (const b of state.buildings) {
      if ((b.kind === 'gas_station' || b.kind === 'pit_stop') && Math.hypot(b.x - p.x, b.z - p.z) < 12) {
        if (b.waterReserve && b.waterReserve >= 15) {
          b.waterReserve -= 15;
          this.addItemToInventory(state, makeItem('purified_water', 1));
          this.onNotify(`Collected Purified Water from ${b.name} (${b.waterReserve}L left).`, 'loot');
          return;
        }
        if (b.fuelReserve && b.fuelReserve >= 10) {
          b.fuelReserve -= 10;
          this.addItemToInventory(state, makeItem('fuel_canister', 1));
          this.onNotify(`Siphoned 10L Fuel Canister (${b.fuelReserve}L left at station).`, 'loot');
          return;
        }
      }
    }

    // 6. Climb Watchtower (124, -88)?
    if (Math.hypot(124 - p.x, -88 - p.z) < 4.5) {
      p.y = p.y > 2 ? 0 : 5.3;
      this.onNotify(p.y > 2 ? 'Climbed watchtower ladder.' : 'Descended watchtower ladder.', 'info');
      return;
    }

    this.onNotify('Nothing interactive within reach.', 'info');
  }

  barricadeNearestDoor(state: NightFallWorldState) {
    const p = state.player;
    const plank = state.inventory.find((i) => i.id === 'timber_plank' && i.qty > 0);
    if (!plank) {
      this.onNotify('Need Timber Planks to barricade.', 'warn');
      return;
    }
    for (const b of state.buildings) {
      const d = b.doors[0];
      if (d && Math.hypot(d.worldX - p.x, d.worldZ - p.z) < 4.5) {
        plank.qty -= 1;
        if (plank.qty <= 0) state.inventory = state.inventory.filter((i) => i.qty > 0);
        d.isOpen = false;
        d.barricadeHp = Math.min(100, d.barricadeHp + 50);
        b.secured = true;
        this.grantSkillXp(state, 'mechanics', 20);
        this.assets.playSound('hit');
        this.onNotify(`Barricaded ${b.name} (${d.barricadeHp}%). Building secured against spawns.`, 'info');
        return;
      }
    }
    this.onNotify('Move near a building door to barricade it.', 'warn');
  }

  repairNearestVehicle(state: NightFallWorldState) {
    const p = state.player;
    const v = state.vehicles.find((x) => Math.hypot(x.x - p.x, x.z - p.z) < 5.5);
    if (!v) {
      this.onNotify('Stand next to a vehicle to repair it.', 'warn');
      return;
    }
    if (v.kind === 'tank') {
      const kit = state.inventory.find((i) => i.id === 'tank_armor_kit' && i.qty > 0);
      if (!kit || state.skills.mechanics.level < 3) {
        this.onNotify('Tank repairs require Heavy Armored Hull Kit & Mechanics Lv 3.', 'warn');
        return;
      }
      kit.qty -= 1;
      if (kit.qty <= 0) state.inventory = state.inventory.filter((i) => i.qty > 0);
      v.durability = Math.min(v.maxDurability, v.durability + 180);
      v.engineHealth = 100;
      this.grantSkillXp(state, 'mechanics', 85);
      this.onNotify('Restored Sentinel Heavy Tank turbine and armor.', 'loot');
      return;
    }
    const scrap = state.inventory.find((i) => i.id === 'scrap_parts' && i.qty > 0);
    if (!scrap) {
      this.onNotify('Need Mechanical Scrap & Wire to repair.', 'warn');
      return;
    }
    scrap.qty -= 1;
    if (scrap.qty <= 0) state.inventory = state.inventory.filter((i) => i.qty > 0);
    v.durability = Math.min(v.maxDurability, v.durability + 35);
    v.engineHealth = Math.min(100, v.engineHealth + 35);
    this.grantSkillXp(state, 'mechanics', 25);
    this.onNotify(`Repaired ${v.name} (Hull ${Math.round(v.durability)}%).`, 'loot');
  }

  useOrEquipItem(state: NightFallWorldState, itemId: string) {
    const item = state.inventory.find((i) => i.id === itemId);
    if (!item) return;

    if (item.category === 'weapon' || item.category === 'ranged' || item.category === 'legendary') {
      state.inventory.forEach((i) => {
        if (i.category === 'weapon' || i.category === 'ranged' || i.category === 'legendary') i.equipped = false;
      });
      item.equipped = true;
      state.equippedWeaponId = item.id;
      this.onNotify(`Equipped ${item.name}.`, 'info');
      return;
    }

    if (item.category === 'armor') {
      state.inventory.forEach((i) => {
        if (i.category === 'armor') i.equipped = false;
      });
      item.equipped = true;
      state.equippedArmorId = item.id;
      this.onNotify(`Equipped ${item.name}.`, 'info');
      return;
    }

    if (item.category === 'spell') {
      state.inventory.forEach((i) => {
        if (i.category === 'spell') i.equipped = false;
      });
      item.equipped = true;
      state.equippedSpellId = item.id;
      this.onNotify(`Attuned ${item.name}.`, 'info');
      return;
    }

    if (item.category === 'medical') {
      const bonus = 1 + (state.skills.medicine.level - 1) * 0.12;
      if (item.healAmount) {
        state.survival.hp = Math.min(state.survival.maxHp, state.survival.hp + Math.round(item.healAmount * bonus));
      }
      if (item.id === 'sterile_bandage' || item.id === 'trauma_medkit' || item.id === 'herbal_poultice') {
        for (const inj of state.survival.injuries) inj.bandaged = true;
        state.survival.infectionRisk = Math.max(0, state.survival.infectionRisk - 30);
      }
      if (item.id === 'wood_splint' || item.id === 'trauma_medkit') {
        for (const inj of state.survival.injuries) inj.splinted = true;
      }
      state.survival.injuries = state.survival.injuries.filter((inj) => !(inj.bandaged && inj.splinted));
      this.consumeOne(state, item);
      this.grantSkillXp(state, 'medicine', 22);
      this.assets.playSound('pickup');
      this.onNotify(`Applied ${item.name}.`, 'info');
      return;
    }

    if (item.category === 'food') {
      if (item.hungerRestore) state.survival.hunger = Math.min(100, state.survival.hunger + item.hungerRestore);
      if (item.thirstRestore) state.survival.thirst = Math.min(100, state.survival.thirst + item.thirstRestore);
      if (item.fatigueRestore) state.survival.fatigue = Math.max(0, state.survival.fatigue - item.fatigueRestore);
      this.consumeOne(state, item);
      this.assets.playSound('pickup');
      this.onNotify(`Consumed ${item.name}.`, 'info');
      return;
    }

    if (item.id === 'camping_kit') {
      if (state.player.insideBuildingId) {
        this.onNotify('Deploy Camp Kit outdoors.', 'warn');
        return;
      }
      state.player.campPos = { x: state.player.x + 2, z: state.player.z + 1.5 };
      state.survival.fatigue = Math.max(0, state.survival.fatigue - 55);
      state.survival.hp = Math.min(state.survival.maxHp, state.survival.hp + 15);
      state.time.inGameSeconds += 4 * 3600;
      this.onNotify('Set up Campfire & rested 4 hours.', 'info');
      return;
    }

    if (item.id === 'fuel_canister') {
      const v = state.vehicles.find((x) => Math.hypot(x.x - state.player.x, x.z - state.player.z) < 6);
      if (!v) {
        this.onNotify('Stand near a vehicle to refuel.', 'warn');
        return;
      }
      v.fuel = Math.min(v.maxFuel, v.fuel + 30);
      this.consumeOne(state, item);
      this.onNotify(`Refueled ${v.name} (+30L).`, 'loot');
    }
  }

  private consumeOne(state: NightFallWorldState, item: GameItem) {
    item.qty -= 1;
    if (item.qty <= 0) {
      state.inventory = state.inventory.filter((x) => x.qty > 0);
    }
  }

  addItemToInventory(state: NightFallWorldState, newItem: GameItem) {
    const existing = state.inventory.find((i) => i.id === newItem.id);
    if (existing) {
      existing.qty += newItem.qty;
    } else {
      state.inventory.push(newItem);
    }
  }

  grantSkillXp(state: NightFallWorldState, skillId: SkillId, amount: number) {
    const sk = state.skills[skillId];
    if (!sk) return;
    sk.xp += amount;
    while (sk.xp >= sk.nextXp) {
      sk.xp -= sk.nextXp;
      sk.level += 1;
      sk.nextXp = sk.level * 100;
      const perkName = `${sk.name} Mastery Tier ${sk.level}`;
      if (!sk.perksUnlocked.includes(perkName)) sk.perksUnlocked.push(perkName);
      this.onNotify(`Skill Level Up: ${sk.name} Lv ${sk.level}!`, 'loot');
    }
  }

  buildNpcDialogue(state: NightFallWorldState, npc: WorldNpc): NpcDialogueScene {
    const biomeName = BIOME_LABELS[getBiomeAt(state.player.x, state.player.z, state.genre)];
    const armor = state.inventory.find((i) => i.id === state.equippedArmorId);
    const weatherNote =
      state.time.weather === 'rain' || state.time.weather === 'storm'
        ? 'Rain drums across the ground as we speak.'
        : state.time.weather === 'fog'
        ? 'Thick fog clings to the treeline beyond us.'
        : `Clear air across ${biomeName}.`;
    const outfitNote = armor
      ? `I notice you're wearing that ${armor.name} — smart choice out here.`
      : 'Travel light if you have to, just keep your guard up.';

    const lastMem = npc.memories[0]?.summary;
    const greeting = lastMem
      ? `"${lastMem}" — ${npc.name} nods as you approach.`
      : `"Stay sharp, ${state.character.name}. ${npc.goal}."`;

    const quest = npc.questId ? state.quests.find((q) => q.id === npc.questId && !q.completed) : null;

    const choices: NpcDialogueChoice[] = [
      {
        id: 'talk-rumor',
        label: 'Ask about local rumors & territorial control',
        skillCheck: { skill: 'arcanaSpeech', dc: 9 },
        trustDelta: 6,
        friendDelta: 5,
        memoryNote: 'Exchanged field intelligence and local rumors.',
        replyText: `${FACTIONS[npc.faction].name} holds tight discipline here. Watch for weekly water refills at Redrock Pit Stop, and never fire unmuffled rounds near city hospitals unless you're ready to run.`,
      },
      {
        id: 'trade-ration',
        label: 'Trade 35 coins for Trauma Kit / Supplies',
        coinCost: 35,
        grantItemId: npc.id === 'npc-claire' ? 'trauma_medkit' : 'sterile_bandage',
        trustDelta: 4,
        repDelta: 5,
        replyText: `Fair trade. Keep that gear ready — injuries left unbandaged will slow you down when hunters close in.`,
      },
      {
        id: 'romance-bond',
        label:
          npc.romance >= 30
            ? 'Share a quiet moment together (Deepen Adult Romance)'
            : 'Offer sincere support & companionship (Friendship / Romance)',
        trustDelta: 7,
        friendDelta: 8,
        romanceDelta: 14,
        memoryNote: 'Shared an honest quiet moment amid the chaos.',
        replyText:
          npc.romance >= 30
            ? `${npc.name} steps closer, lowering their guard completely. "Whatever happens to ${biomeName}, I'm glad you came back alive."`
            : `${npc.name} exhales and offers a genuine half-smile. "Most people only take. Knowing someone watches my back means something."`,
      },
      {
        id: 'claim-business',
        label: 'Invest 160 coins in a regional Supply Outpost (Business Ownership)',
        coinCost: 160,
        repDelta: 10,
        decisionKey: `biz_${npc.biome}`,
        decisionVal: 'owned',
        replyText: `Deal struck. Your stake in ${biomeName} trade routes now pays daily coin dividends and expands your faction standing.`,
      },
    ];

    if (quest) {
      choices.unshift({
        id: 'quest-status',
        label: `Discuss mission: ${quest.title}`,
        trustDelta: 5,
        replyText: `${quest.description} Objective: ${quest.objective}`,
      });
    }

    return {
      npc,
      greeting,
      contextLine: `${weatherNote} ${outfitNote} · Faction: ${FACTIONS[npc.faction].name} (Trust ${npc.trust} · Bond ${npc.friendship})`,
      choices,
    };
  }

  applyDialogueChoice(state: NightFallWorldState, npcId: string, choice: NpcDialogueChoice): string {
    const npc = state.npcs.find((n) => n.id === npcId);
    if (!npc) return '';

    if (choice.coinCost && state.economy.coins < choice.coinCost) {
      return `You need ${choice.coinCost} coins for that exchange.`;
    }
    if (choice.coinCost) state.economy.coins -= choice.coinCost;
    if (choice.coinReward) state.economy.coins += choice.coinReward;

    if (choice.skillCheck) {
      const lvl = state.skills[choice.skillCheck.skill].level;
      const roll = Math.floor(Math.random() * 12) + 1 + lvl * 2;
      this.grantSkillXp(state, choice.skillCheck.skill, 20);
      if (roll < choice.skillCheck.dc) {
        npc.trust = Math.max(0, npc.trust - 3);
        return `[Skill Check ${roll}/${choice.skillCheck.dc} Failed] ${npc.name} eyes you skeptically and keeps quiet.`;
      }
    }

    if (choice.trustDelta) npc.trust = Math.min(100, Math.max(0, npc.trust + choice.trustDelta));
    if (choice.friendDelta) npc.friendship = Math.min(100, Math.max(0, npc.friendship + choice.friendDelta));
    if (choice.romanceDelta) npc.romance = Math.min(100, Math.max(0, npc.romance + choice.romanceDelta));
    if (choice.repDelta) {
      state.economy.factionRep[npc.faction] = Math.min(
        100,
        (state.economy.factionRep[npc.faction] || 0) + choice.repDelta
      );
    }
    if (choice.grantItemId) {
      this.addItemToInventory(state, makeItem(choice.grantItemId, 1));
    }
    if (choice.decisionKey && choice.decisionVal) {
      state.storyDecisions[choice.decisionKey] = choice.decisionVal;
      if (choice.decisionKey.startsWith('biz_') && !state.economy.ownedBusinesses.includes(choice.decisionKey)) {
        state.economy.ownedBusinesses.push(choice.decisionKey);
      }
    }
    if (choice.memoryNote) {
      npc.memories.unshift({ summary: choice.memoryNote, day: state.time.day, impact: choice.trustDelta || 4 });
      npc.memories = npc.memories.slice(0, 12);
    }
    this.assets.playSound('pickup');
    return choice.replyText;
  }

  spawnAdminItem(state: NightFallWorldState, itemId: string) {
    const found = ITEM_CATALOG.find((x) => x.id === itemId);
    if (!found) return;
    this.addItemToInventory(state, makeItem(itemId, 1));
    this.onNotify(`[Admin] Spawned ${found.name} into inventory.`, 'loot');
    diagnostics.log('gameplay', 'info', `Admin spawned item: ${found.id}`);
  }
}
