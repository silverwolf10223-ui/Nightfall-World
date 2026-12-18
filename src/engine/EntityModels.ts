import * as THREE from 'three';
import {
  CharacterCustomization,
  VehicleKind,
  ZombieKind,
} from '../types/game';

export interface ArticulatedHumanoid {
  root: THREE.Group;
  hips: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  weaponGroup: THREE.Group;
  shadowPlane: THREE.Mesh;
}

export function createHumanoidMesh(
  custom: {
    gender: 'female' | 'male';
    skinTone: string;
    hairStyle?: CharacterCustomization['hairStyle'];
    hairColor: string;
    jacketColor: string;
    pantsColor: string;
    outfitStyle?: CharacterCustomization['outfitStyle'];
    backpackStyle?: CharacterCustomization['backpackStyle'];
    isZombie?: boolean;
    zombieKind?: ZombieKind;
  },
  contactShadowTex?: THREE.Texture
): ArticulatedHumanoid {
  const root = new THREE.Group();
  const isFemale = custom.gender === 'female';
  const isBoss = custom.zombieKind === 'boss_abomination';
  const scale = isBoss ? 1.52 : isFemale ? 0.96 : 1.02;
  root.scale.setScalar(scale);

  const skinMat = new THREE.MeshStandardMaterial({
    color: custom.isZombie
      ? custom.zombieKind === 'desert_burnt'
        ? '#5b4034'
        : custom.zombieKind === 'forest_stalker'
        ? '#5b6c55'
        : '#7c8b78'
      : custom.skinTone,
    roughness: 0.72,
    metalness: 0.04,
  });

  const jacketMat = new THREE.MeshStandardMaterial({
    color: custom.jacketColor,
    roughness: custom.outfitStyle === 'tactical_coat' ? 0.55 : 0.82,
    metalness: custom.zombieKind === 'military_armored' || custom.zombieKind === 'medieval_risen' ? 0.45 : 0.06,
  });

  const pantsMat = new THREE.MeshStandardMaterial({
    color: custom.pantsColor,
    roughness: 0.88,
    metalness: 0.04,
  });

  const bootMat = new THREE.MeshStandardMaterial({
    color: '#181a1f',
    roughness: 0.6,
    metalness: 0.15,
  });

  const hairMat = new THREE.MeshStandardMaterial({
    color: custom.hairColor,
    roughness: 0.76,
    metalness: 0.05,
  });

  const shadowMat = new THREE.MeshBasicMaterial({
    map: contactShadowTex || null,
    color: 0x000000,
    transparent: true,
    opacity: contactShadowTex ? 0.75 : 0.35,
    depthWrite: false,
  });
  const shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.15), shadowMat);
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.03;
  root.add(shadowPlane);

  const hips = new THREE.Group();
  hips.position.y = 0.92;
  root.add(hips);

  // Pelvis
  const pelvisGeo = new THREE.CylinderGeometry(isFemale ? 0.165 : 0.175, isFemale ? 0.18 : 0.17, 0.2, 12);
  const pelvis = new THREE.Mesh(pelvisGeo, pantsMat);
  pelvis.castShadow = true;
  hips.add(pelvis);

  // Torso group
  const torso = new THREE.Group();
  torso.position.y = 0.12;
  hips.add(torso);

  const chestTop = isFemale ? 0.19 : 0.235;
  const chestWaist = isFemale ? 0.145 : 0.175;
  const chestMesh = new THREE.Mesh(new THREE.CylinderGeometry(chestTop, chestWaist, 0.48, 12), jacketMat);
  chestMesh.position.y = 0.25;
  chestMesh.scale.set(1.16, 1, 0.72);
  chestMesh.castShadow = true;
  torso.add(chestMesh);

  // Jacket collar / tactical harness detail
  const collar = new THREE.Mesh(
    new THREE.TorusGeometry(0.11, 0.028, 8, 16),
    new THREE.MeshStandardMaterial({ color: '#1e2430', roughness: 0.7, metalness: 0.2 })
  );
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.5;
  torso.add(collar);

  if (custom.backpackStyle && custom.backpackStyle !== 'none') {
    const packMat = new THREE.MeshStandardMaterial({
      color: custom.backpackStyle === 'military_pack' ? '#3d4a35' : '#5e432e',
      roughness: 0.85,
      metalness: 0.1,
    });
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.36, 0.16), packMat);
    pack.position.set(0, 0.26, -0.17);
    pack.castShadow = true;
    torso.add(pack);
    const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.26, 10), new THREE.MeshStandardMaterial({ color: '#946b3b', roughness: 0.9 }));
    roll.rotation.z = Math.PI / 2;
    roll.position.set(0, 0.46, -0.17);
    torso.add(roll);
  }

  // Head + Neck + Facial Detail + Hair
  const head = new THREE.Group();
  head.position.y = 0.54;
  torso.add(head);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.1, 10), skinMat);
  neck.position.y = 0.03;
  head.add(neck);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.128, 16, 14), skinMat);
  skull.scale.set(0.92, 1.08, 0.96);
  skull.position.y = 0.17;
  skull.castShadow = true;
  head.add(skull);

  // Eyes
  const eyeColor = custom.isZombie
    ? custom.zombieKind === 'boss_abomination'
      ? 0xff3b30
      : 0xfbbf24
    : 0x1e293b;
  const eyeMat = new THREE.MeshStandardMaterial({
    color: eyeColor,
    emissive: custom.isZombie ? eyeColor : 0x000000,
    emissiveIntensity: custom.isZombie ? 1.4 : 0,
    roughness: 0.3,
  });
  const leftEye = new THREE.Mesh(new THREE.SphereGeometry(0.017, 8, 8), eyeMat);
  leftEye.position.set(-0.044, 0.18, 0.11);
  const rightEye = leftEye.clone();
  rightEye.position.x = 0.044;
  head.add(leftEye, rightEye);

  // Hair cap + style
  if (!custom.isZombie || custom.zombieKind === 'walker') {
    const hairCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.134, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.58),
      hairMat
    );
    hairCap.position.y = 0.18;
    hairCap.rotation.x = -0.15;
    head.add(hairCap);

    if (custom.hairStyle === 'ponytail' || custom.hairStyle === 'braid') {
      const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.018, 0.24, 8), hairMat);
      tail.position.set(0, 0.1, -0.13);
      tail.rotation.x = 0.35;
      head.add(tail);
    } else if (custom.hairStyle === 'shoulder') {
      const drape = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.145, 0.22, 12, 1, true, Math.PI * 0.65, Math.PI * 0.7), hairMat);
      drape.position.set(0, 0.11, -0.02);
      head.add(drape);
    }
  }

  if (custom.zombieKind === 'military_armored' || custom.zombieKind === 'medieval_risen') {
    const helm = new THREE.Mesh(
      new THREE.SphereGeometry(0.145, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
      new THREE.MeshStandardMaterial({
        color: custom.zombieKind === 'medieval_risen' ? '#64748b' : '#3d4736',
        metalness: 0.65,
        roughness: 0.38,
      })
    );
    helm.position.y = 0.19;
    head.add(helm);
  }

  // Arms (articulated shoulder + upper + forearm + hand)
  const makeArm = (side: -1 | 1) => {
    const armGroup = new THREE.Group();
    armGroup.position.set(side * (chestTop + 0.055), 0.45, 0);
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.044, 0.26, 10), jacketMat);
    upper.position.y = -0.13;
    upper.castShadow = true;
    const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.035, 0.24, 10), skinMat);
    fore.position.y = -0.35;
    fore.castShadow = true;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.038, 8, 8), skinMat);
    hand.position.y = -0.48;
    armGroup.add(upper, fore, hand);
    torso.add(armGroup);
    return armGroup;
  };

  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);

  const weaponGroup = new THREE.Group();
  weaponGroup.position.set(0, -0.47, 0.08);
  const blade = new THREE.Mesh(
    new THREE.BoxGeometry(0.035, 0.05, 0.62),
    new THREE.MeshStandardMaterial({ color: '#94a3b8', metalness: 0.85, roughness: 0.25 })
  );
  blade.position.z = 0.26;
  const grip = new THREE.Mesh(
    new THREE.CylinderGeometry(0.022, 0.022, 0.16, 8),
    new THREE.MeshStandardMaterial({ color: '#451a03', roughness: 0.8 })
  );
  grip.rotation.x = Math.PI / 2;
  weaponGroup.add(blade, grip);
  weaponGroup.visible = !custom.isZombie;
  rightArm.add(weaponGroup);

  // Legs (thigh + shin + boot)
  const makeLeg = (side: -1 | 1) => {
    const legGroup = new THREE.Group();
    legGroup.position.set(side * 0.105, -0.04, 0);
    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.058, 0.42, 10), pantsMat);
    thigh.position.y = -0.21;
    thigh.castShadow = true;
    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.044, 0.4, 10), pantsMat);
    shin.position.y = -0.6;
    shin.castShadow = true;
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.1, 0.2), bootMat);
    boot.position.set(0, -0.83, 0.035);
    boot.castShadow = true;
    legGroup.add(thigh, shin, boot);
    hips.add(legGroup);
    return legGroup;
  };

  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);

  return {
    root,
    hips,
    torso,
    head,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    weaponGroup,
    shadowPlane,
  };
}

export function animateHumanoid(
  rig: ArticulatedHumanoid,
  opts: {
    speed: number;
    time: number;
    stance: 'stand' | 'crouch' | 'jump' | 'swim' | 'climb' | 'drive';
    attackTime?: number;
    isZombie?: boolean;
    dead?: boolean;
    ragdollTime?: number;
  }
) {
  if (opts.dead || (opts.ragdollTime && opts.ragdollTime > 0)) {
    rig.hips.position.y = 0.25;
    rig.root.rotation.x = -Math.PI / 2;
    rig.leftArm.rotation.z = -0.5;
    rig.rightArm.rotation.z = 0.6;
    return;
  }
  rig.root.rotation.x = 0;

  if (opts.stance === 'drive') {
    rig.hips.position.y = 0.56;
    rig.leftLeg.rotation.x = -1.2;
    rig.rightLeg.rotation.x = -1.2;
    rig.leftArm.rotation.x = -0.9;
    rig.rightArm.rotation.x = -0.9;
    rig.torso.rotation.x = 0.1;
    return;
  }

  const crouch = opts.stance === 'crouch';
  const swim = opts.stance === 'swim';
  rig.hips.position.y = crouch ? 0.64 : swim ? 0.55 : 0.92 + Math.abs(Math.sin(opts.time * 8)) * Math.min(0.05, opts.speed * 0.008);
  rig.torso.rotation.x = crouch ? 0.42 : opts.isZombie ? 0.24 : opts.speed > 5 ? 0.16 : 0.03;

  const stride = Math.min(1, opts.speed / 5.5);
  const freq = opts.speed > 6 ? 11 : 7.5;
  const swing = Math.sin(opts.time * freq) * 0.68 * stride;

  rig.leftLeg.rotation.x = swim ? Math.sin(opts.time * 7) * 0.5 : swing;
  rig.rightLeg.rotation.x = swim ? -Math.sin(opts.time * 7) * 0.5 : -swing;

  if (opts.isZombie) {
    rig.leftArm.rotation.x = -1.35 + Math.sin(opts.time * 3.4) * 0.14;
    rig.rightArm.rotation.x = -1.3 + Math.cos(opts.time * 3.1) * 0.14;
  } else if (swim) {
    rig.leftArm.rotation.x = -1.4 + Math.sin(opts.time * 5.5) * 0.9;
    rig.rightArm.rotation.x = -1.4 - Math.sin(opts.time * 5.5) * 0.9;
  } else {
    rig.leftArm.rotation.x = -swing * 0.75;
    if (opts.attackTime && opts.attackTime > 0) {
      const p = 1 - opts.attackTime / 0.28;
      rig.rightArm.rotation.x = -2.1 + p * 2.5;
      rig.rightArm.rotation.y = Math.sin(p * Math.PI) * 0.65;
    } else {
      rig.rightArm.rotation.x = swing * 0.75;
      rig.rightArm.rotation.y = 0;
    }
  }
  rig.head.rotation.y = Math.sin(opts.time * 1.4) * 0.06;
}

export interface VehicleRig {
  group: THREE.Group;
  wheels: THREE.Mesh[];
  headlightLeft: THREE.SpotLight;
  headlightRight: THREE.SpotLight;
  turret?: THREE.Group;
}

export function createVehicleMesh(kind: VehicleKind, colorHex: string): VehicleRig {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: kind === 'tank' ? 0.68 : 0.35,
    metalness: kind === 'tank' ? 0.55 : 0.48,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#93c5fd',
    roughness: 0.1,
    metalness: 0.1,
    transparent: true,
    opacity: 0.55,
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: '#17191e', roughness: 0.88, metalness: 0.08 });
  const rimMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.35, metalness: 0.8 });

  const wheels: THREE.Mesh[] = [];
  const addWheel = (wx: number, wy: number, wz: number, r = 0.42, w = 0.28) => {
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 16), tireMat);
    tire.rotation.z = Math.PI / 2;
    tire.position.set(wx, wy, wz);
    tire.castShadow = true;
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.52, r * 0.52, w + 0.02, 10), rimMat);
    tire.add(hub);
    group.add(tire);
    wheels.push(tire);
  };

  let turret: THREE.Group | undefined;

  if (kind === 'tank') {
    const hull = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.15, 6.0), bodyMat);
    hull.position.y = 1.05;
    hull.castShadow = true;
    hull.receiveShadow = true;
    group.add(hull);

    // Armored tread skirts
    const treadMat = new THREE.MeshStandardMaterial({ color: '#202421', roughness: 0.85, metalness: 0.35 });
    [-1.72, 1.72].forEach((tx) => {
      const tread = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.88, 6.3), treadMat);
      tread.position.set(tx, 0.56, 0);
      tread.castShadow = true;
      group.add(tread);
    });

    turret = new THREE.Group();
    turret.position.set(0, 1.9, -0.2);
    const turretCap = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.32, 0.82, 8), bodyMat);
    turretCap.castShadow = true;
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, 3.8, 12), rimMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.08, 2.2);
    barrel.castShadow = true;
    turret.add(turretCap, barrel);
    group.add(turret);
  } else {
    const dims: Record<Exclude<VehicleKind, 'tank'>, { w: number; l: number; cabH: number; bed: boolean }> = {
      sedan: { w: 2.05, l: 4.5, cabH: 0.72, bed: false },
      pickup: { w: 2.18, l: 5.0, cabH: 0.85, bed: true },
      van: { w: 2.25, l: 5.1, cabH: 1.28, bed: false },
      box_truck: { w: 2.5, l: 6.4, cabH: 1.75, bed: true },
      humvee: { w: 2.38, l: 4.9, cabH: 0.92, bed: false },
    };
    const d = dims[kind];
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(d.w, 0.75, d.l), bodyMat);
    chassis.position.y = 0.82;
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    group.add(chassis);

    const cabin = new THREE.Mesh(
      new THREE.BoxGeometry(d.w - 0.18, d.cabH, d.bed ? d.l * 0.42 : d.l * 0.62),
      kind === 'box_truck' ? new THREE.MeshStandardMaterial({ color: '#d6d3d1', roughness: 0.65 }) : bodyMat
    );
    cabin.position.set(0, 1.2 + d.cabH * 0.45, d.bed ? d.l * 0.14 : -0.15);
    cabin.castShadow = true;
    group.add(cabin);

    if (kind === 'box_truck') {
      const cargo = new THREE.Mesh(
        new THREE.BoxGeometry(d.w + 0.1, 2.0, d.l * 0.62),
        new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.7 })
      );
      cargo.position.set(0, 2.1, -d.l * 0.22);
      cargo.castShadow = true;
      group.add(cargo);
    }

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(d.w - 0.26, d.cabH * 0.65, 0.08), glassMat);
    windshield.position.set(0, 1.28 + d.cabH * 0.35, d.bed ? d.l * 0.36 : d.l * 0.17);
    windshield.rotation.x = -0.22;
    group.add(windshield);

    const zFront = d.l * 0.33;
    const zBack = -d.l * 0.33;
    const xOut = d.w * 0.52;
    addWheel(-xOut, 0.42, zFront);
    addWheel(xOut, 0.42, zFront);
    addWheel(-xOut, 0.42, zBack);
    addWheel(xOut, 0.42, zBack);
  }

  // Headlights
  const makeLight = (lx: number) => {
    const spot = new THREE.SpotLight(0xfff4d6, 0, 38, Math.PI / 5, 0.45, 1.4);
    spot.position.set(lx, 1.05, 2.2);
    spot.target.position.set(lx, 0.2, 16);
    group.add(spot, spot.target);
    return spot;
  };
  const headlightLeft = makeLight(-0.68);
  const headlightRight = makeLight(0.68);

  return { group, wheels, headlightLeft, headlightRight, turret };
}
