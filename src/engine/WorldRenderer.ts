import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  GraphicsSettings,
  NightFallWorldState,
  WorldBuilding,
} from '../types/game';
import { diagnostics } from './DiagnosticsLogger';
import {
  animateHumanoid,
  ArticulatedHumanoid,
  createHumanoidMesh,
  createVehicleMesh,
  VehicleRig,
} from './EntityModels';
import { ProceduralAssets, ProceduralTextureSet } from './ProceduralAssets';

interface BuildingVisual {
  root: THREE.Group;
  roofGroup: THREE.Group;
  doorMeshes: Map<string, THREE.Group>;
  barricadeMeshes: Map<string, THREE.Group>;
  roomShrouds: Map<string, THREE.Mesh>;
  containerMarkers: Map<string, THREE.Mesh>;
}

const _v3A = new THREE.Vector3();
const _v3B = new THREE.Vector3();
const _cSky = new THREE.Color();
const _cGround = new THREE.Color();

export class WorldRenderer {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private assets: ProceduralAssets;
  private textures!: ProceduralTextureSet;
  private isSoftwareGl: boolean;
  private gpuName = 'WebGL2 Adapter';

  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private flashlight: THREE.SpotLight;
  private fog: THREE.FogExp2;

  private playerRig: ArticulatedHumanoid | null = null;
  private playerKey = '';
  private zombieRigs = new Map<string, { rig: ArticulatedHumanoid; kind: string }>();
  private npcRigs = new Map<string, ArticulatedHumanoid>();
  private vehicleRigs = new Map<string, VehicleRig>();
  private buildingVisuals = new Map<string, BuildingVisual>();
  private treeLods: THREE.LOD[] = [];
  private campGroup: THREE.Group;
  private targetRing: THREE.Mesh;
  private weatherPoints: THREE.Points;
  private waterMesh: THREE.Mesh;

  private settings: GraphicsSettings;
  private frameId = 0;
  private disposed = false;
  private suspended = false;
  private menuOrbitMode = true;
  private cameraYaw = 0.72; // Classic Project Zomboid diagonal perspective angle
  private clock = new THREE.Clock();
  private lastTickTime = 0;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private currentFps = 60;
  private onFrameCallback: ((dt: number) => NightFallWorldState | null) | null = null;
  private currentState: NightFallWorldState | null = null;

  constructor(
    container: HTMLElement,
    settings: GraphicsSettings,
    assets: ProceduralAssets,
    onFrame: (dt: number) => NightFallWorldState | null
  ) {
    this.container = container;
    this.settings = settings;
    this.assets = assets;
    this.onFrameCallback = onFrame;

    // Detect Software WebGL cleanly from GPU renderer string
    const probeResult = (() => {
      const probe = document.createElement('canvas');
      const gl = probe.getContext('webgl2');
      if (!gl) return { software: true, gpu: 'Software Fallback' };
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param) || 'WebGL2 GPU');
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      const software = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      return { software, gpu };
    })();

    this.isSoftwareGl = probeResult.software;
    this.gpuName = probeResult.gpu;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && settings.preset !== 'low',
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, settings.preset === 'ultra' ? 2 : 1.5)
    );
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && settings.shadowQuality !== 'off';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      diagnostics.log('crash', 'error', 'WebGL context lost — attempting automatic graphics recovery.');
    });
    this.renderer.domElement.addEventListener('webglcontextrestored', () => {
      diagnostics.log('graphics', 'info', 'WebGL context restored cleanly.');
    });

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#131b29');
    this.fog = new THREE.FogExp2('#131b29', 0.008);
    this.scene.fog = this.fog;

    const aspect = (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(46, aspect, 0.4, Math.max(120, settings.renderDistance + 80));
    this.camera.position.set(14, 17, 14);

    // Mandatory studio environment map for PBR reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.textures = this.assets.buildTextures(
      settings.textureQuality,
      this.renderer.capabilities.getMaxAnisotropy()
    );

    // 3-point atmospheric lighting
    this.hemiLight = new THREE.HemisphereLight(0x94b8e6, 0x3b332b, 0.65);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffe7c2, 1.55);
    this.sunLight.position.set(36, 52, 24);
    this.sunLight.castShadow = !this.isSoftwareGl && settings.shadowQuality !== 'off';
    const shSize = settings.shadowQuality === 'high' ? 2048 : settings.shadowQuality === 'medium' ? 1024 : 512;
    this.sunLight.shadow.mapSize.set(shSize, shSize);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 140;
    const d = 38;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight, this.sunLight.target);

    this.flashlight = new THREE.SpotLight(0xfff1d0, 0, 26, Math.PI / 5.5, 0.55, 1.3);
    this.scene.add(this.flashlight, this.flashlight.target);

    // Target lock ring
    this.targetRing = new THREE.Mesh(
      new THREE.RingGeometry(0.62, 0.78, 24),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b, side: THREE.DoubleSide, transparent: true, opacity: 0.9 })
    );
    this.targetRing.rotation.x = -Math.PI / 2;
    this.targetRing.visible = false;
    this.scene.add(this.targetRing);

    // Player Campfire / Tent group
    this.campGroup = this.buildCampMesh();
    this.campGroup.visible = false;
    this.scene.add(this.campGroup);

    // Weather particles
    this.weatherPoints = this.buildWeatherParticles();
    this.scene.add(this.weatherPoints);

    // Terrain, roads, water, and biome landmarks
    this.waterMesh = this.buildTerrainAndRoads();
    this.buildBiomeFoliageAndProps();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    diagnostics.updateTelemetry({
      gpuRenderer: this.gpuName,
      isSoftwareGl: this.isSoftwareGl,
    });
    diagnostics.log(
      'graphics',
      'info',
      `3D WorldRenderer initialized (${this.gpuName}, preset=${settings.preset}, shadow=${settings.shadowQuality}, renderDist=${settings.renderDistance}m).`
    );

    window.addEventListener('resize', this.handleResize);
    this.startLoop();
  }

  private buildTerrainAndRoads(): THREE.Mesh {
    // Seamless multi-biome open world ground (520m x 520m)
    const groundGroup = new THREE.Group();

    const baseGrass = new THREE.Mesh(
      new THREE.PlaneGeometry(540, 540),
      new THREE.MeshStandardMaterial({ map: this.textures.grass, roughness: 0.94, metalness: 0.02 })
    );
    baseGrass.rotation.x = -Math.PI / 2;
    baseGrass.receiveShadow = true;
    groundGroup.add(baseGrass);

    // Pinecrest Forest Moss Region (West: x < -75)
    const forestPatch = new THREE.Mesh(
      new THREE.CircleGeometry(145, 36),
      new THREE.MeshStandardMaterial({ map: this.textures.forest, roughness: 0.95 })
    );
    forestPatch.rotation.x = -Math.PI / 2;
    forestPatch.position.set(-145, 0.02, -10);
    forestPatch.receiveShadow = true;
    groundGroup.add(forestPatch);

    // Redrock Desert Badlands (South: z > 85)
    const desertPatch = new THREE.Mesh(
      new THREE.PlaneGeometry(460, 200),
      new THREE.MeshStandardMaterial({ map: this.textures.desert, roughness: 0.92 })
    );
    desertPatch.rotation.x = -Math.PI / 2;
    desertPatch.position.set(10, 0.025, 185);
    desertPatch.receiveShadow = true;
    groundGroup.add(desertPatch);

    // Greyhaven Metro Concrete District (East)
    const cityConcrete = new THREE.Mesh(
      new THREE.PlaneGeometry(135, 145),
      new THREE.MeshStandardMaterial({ map: this.textures.concrete, roughness: 0.86 })
    );
    cityConcrete.rotation.x = -Math.PI / 2;
    cityConcrete.position.set(118, 0.03, 18);
    cityConcrete.receiveShadow = true;
    groundGroup.add(cityConcrete);

    // Fort Ironclad Military Sector (Northeast)
    const milTarmac = new THREE.Mesh(
      new THREE.PlaneGeometry(110, 100),
      new THREE.MeshStandardMaterial({ map: this.textures.asphalt, roughness: 0.82 })
    );
    milTarmac.rotation.x = -Math.PI / 2;
    milTarmac.position.set(148, 0.032, -100);
    milTarmac.receiveShadow = true;
    groundGroup.add(milTarmac);

    // Winding organic highways (fewer roads, non-grid curves!)
    const makeRoadCurve = (pts: [number, number][], width: number, mat: THREE.Material) => {
      const curve = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, 0.048, z)));
      const segs = 48;
      const frames = curve.computeFrenetFrames(segs, false);
      const positions: number[] = [];
      const uvs: number[] = [];
      const indices: number[] = [];
      const up = new THREE.Vector3(0, 1, 0);

      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const p = curve.getPointAt(t);
        const tangent = frames.tangents[i];
        const side = new THREE.Vector3().crossVectors(tangent, up).normalize().multiplyScalar(width * 0.5);
        positions.push(p.x - side.x, p.y, p.z - side.z);
        positions.push(p.x + side.x, p.y, p.z + side.z);
        uvs.push(0, t * 18, 1, t * 18);
        if (i < segs) {
          const base = i * 2;
          indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = true;
      return mesh;
    };

    const roadMat = new THREE.MeshStandardMaterial({
      map: this.textures.asphalt,
      roughness: 0.85,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });

    // Natural main highway curving from West Suburbs -> East City -> North Military
    groundGroup.add(
      makeRoadCurve(
        [
          [-95, -4],
          [-35, -3],
          [8, 0],
          [55, 8],
          [92, 6],
          [135, -26],
          [148, -82],
        ],
        6.2,
        roadMat
      )
    );
    // Natural south desert artery with dynamic roadblock cones
    groundGroup.add(
      makeRoadCurve(
        [
          [4, 2],
          [-6, 46],
          [12, 92],
          [6, 134],
          [-48, 138],
        ],
        5.4,
        roadMat
      )
    );

    // Pinecrest Swimmable Lake (West-Southwest at -112, 16)
    const lakeBed = new THREE.Mesh(
      new THREE.CircleGeometry(24, 32),
      new THREE.MeshStandardMaterial({ color: '#1b2c2a', roughness: 0.95 })
    );
    lakeBed.rotation.x = -Math.PI / 2;
    lakeBed.position.set(-112, 0.035, 16);
    groundGroup.add(lakeBed);

    const water = new THREE.Mesh(
      new THREE.CircleGeometry(22.5, 32),
      new THREE.MeshPhysicalMaterial({
        color: '#1e5c6e',
        roughness: 0.14,
        metalness: 0.1,
        transparent: true,
        opacity: 0.78,
      })
    );
    water.rotation.x = -Math.PI / 2;
    water.position.set(-112, 0.16, 16);
    groundGroup.add(water);

    // Sunken underwater treasure chest visible beneath surface
    const chest = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 0.7, 0.8),
      new THREE.MeshStandardMaterial({ color: '#b45309', metalness: 0.5, roughness: 0.4 })
    );
    chest.position.set(-112, 0.08, 16);
    groundGroup.add(chest);

    this.scene.add(groundGroup);
    return water;
  }

  private buildBiomeFoliageAndProps() {
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#4a3525', roughness: 0.92 });
    const pineMatA = new THREE.MeshStandardMaterial({ color: '#244229', roughness: 0.86 });
    const pineMatB = new THREE.MeshStandardMaterial({ color: '#2d5131', roughness: 0.84 });
    const rockMat = new THREE.MeshStandardMaterial({ color: '#7b5a3c', roughness: 0.9 });

    const createPineLOD = (x: number, z: number, scale: number) => {
      const lod = new THREE.LOD();

      // High detail composite tree (4 parts)
      const hi = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 2.2, 8), trunkMat);
      trunk.position.y = 1.1;
      trunk.castShadow = true;
      const tier1 = new THREE.Mesh(new THREE.ConeGeometry(1.65, 2.4, 9), pineMatA);
      tier1.position.y = 2.5;
      tier1.castShadow = true;
      const tier2 = new THREE.Mesh(new THREE.ConeGeometry(1.25, 2.1, 9), pineMatB);
      tier2.position.y = 3.8;
      tier2.castShadow = true;
      const tier3 = new THREE.Mesh(new THREE.ConeGeometry(0.75, 1.6, 8), pineMatA);
      tier3.position.y = 4.9;
      hi.add(trunk, tier1, tier2, tier3);

      // Low detail distant tree (2 parts)
      const lo = new THREE.Group();
      const loTrunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 2.0, 5), trunkMat);
      loTrunk.position.y = 1.0;
      const loCrown = new THREE.Mesh(new THREE.ConeGeometry(1.5, 4.2, 6), pineMatA);
      loCrown.position.y = 3.5;
      lo.add(loTrunk, loCrown);

      lod.addLevel(hi, 0);
      lod.addLevel(lo, 65);
      lod.position.set(x, 0, z);
      lod.scale.setScalar(scale);
      this.scene.add(lod);
      this.treeLods.push(lod);
    };

    // Organic forest groves & suburban tree clusters (avoiding roads & buildings)
    const treeCoords: [number, number, number][] = [
      [-92, -38, 1.1], [-104, -52, 1.3], [-132, -40, 1.15], [-142, -14, 1.25],
      [-96, 36, 1.05], [-136, 44, 1.2], [-152, 12, 1.3], [-82, -26, 0.95],
      [-38, -28, 1.0], [-42, 4, 0.92], [12, -36, 1.08], [48, -32, 1.0],
      [-52, -52, 1.18], [62, -52, 1.02], [-78, 42, 1.15], [72, 48, 0.95],
      [-124, -66, 1.25], [-156, -54, 1.35], [-102, 56, 1.1], [-66, 62, 1.0],
    ];
    for (const [tx, tz, sc] of treeCoords) {
      createPineLOD(tx, tz, sc);
    }

    // Redrock Sandstone Mesas & Desert Boulders (South)
    const rockSpots: [number, number, number][] = [
      [-28, 108, 2.2], [38, 114, 2.6], [56, 142, 3.2], [-66, 146, 2.8], [24, 152, 2.0],
    ];
    for (const [rx, rz, rs] of rockSpots) {
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(rs, 1), rockMat);
      rock.scale.set(1.4, 0.85, 1.15);
      rock.position.set(rx, rs * 0.45, rz);
      rock.castShadow = true;
      rock.receiveShadow = true;
      this.scene.add(rock);
    }

    // Dynamic road closure barrier on east highway approach (x=54, z=8)
    const barrierGroup = new THREE.Group();
    barrierGroup.position.set(54, 0, 8);
    barrierGroup.rotation.y = 0.25;
    const jerseyMat = new THREE.MeshStandardMaterial({ color: '#8a8f98', roughness: 0.88 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: '#ea580c', roughness: 0.55 });
    for (let i = -1; i <= 1; i += 2) {
      const jersey = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.95, 0.65), jerseyMat);
      jersey.position.set(i * 1.4, 0.48, 0);
      jersey.castShadow = true;
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.72, 10), stripeMat);
      cone.position.set(i * 2.7, 0.36, 0.8);
      barrierGroup.add(jersey, cone);
    }
    this.scene.add(barrierGroup);

    // Fort Ironclad Perimeter Watchtower with climbable ladder
    const tower = new THREE.Group();
    tower.position.set(124, 0, -88);
    const legMat = new THREE.MeshStandardMaterial({ color: '#333b2e', roughness: 0.8, metalness: 0.35 });
    [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]].forEach(([lx, lz]) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 5.2, 8), legMat);
      post.position.set(lx, 2.6, lz);
      post.castShadow = true;
      tower.add(post);
    });
    const deck = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.3, 4.2), legMat);
    deck.position.y = 5.1;
    deck.castShadow = true;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(3.2, 1.6, 4), legMat);
    roof.rotation.y = Math.PI / 4;
    roof.position.y = 7.4;
    tower.add(deck, roof);
    this.scene.add(tower);
  }

  private buildCampMesh(): THREE.Group {
    const g = new THREE.Group();
    const tentMat = new THREE.MeshStandardMaterial({ color: '#c25927', roughness: 0.85, side: THREE.DoubleSide });
    const tent = new THREE.Mesh(new THREE.ConeGeometry(1.45, 1.5, 4), tentMat);
    tent.rotation.y = Math.PI / 4;
    tent.position.set(-1.3, 0.75, 0);
    tent.castShadow = true;

    const stoneMat = new THREE.MeshStandardMaterial({ color: '#57534e', roughness: 0.9 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.16, 0), stoneMat);
      st.position.set(Math.cos(a) * 0.45 + 0.9, 0.12, Math.sin(a) * 0.45);
      g.add(st);
    }
    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.22, 0.55, 8),
      new THREE.MeshBasicMaterial({ color: 0xf97316 })
    );
    flame.position.set(0.9, 0.32, 0);
    const fireLight = new THREE.PointLight(0xff8c2b, 2.8, 13, 1.6);
    fireLight.position.set(0.9, 0.75, 0);
    g.add(tent, flame, fireLight);
    return g;
  }

  private buildWeatherParticles(): THREE.Points {
    const count = 900;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 60;
      pos[i * 3 + 1] = Math.random() * 24;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 60;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xa5c8f0,
      size: 0.16,
      transparent: true,
      opacity: 0.65,
    });
    const pts = new THREE.Points(geo, mat);
    pts.visible = false;
    pts.frustumCulled = false;
    return pts;
  }

  private ensureBuildingsSynced(state: NightFallWorldState) {
    for (const b of state.buildings) {
      let vis = this.buildingVisuals.get(b.id);
      if (!vis) {
        vis = this.createBuildingVisual(b);
        this.buildingVisuals.set(b.id, vis);
        this.scene.add(vis.root);
      }

      // Cutaway roof when player is inside!
      const isInside = state.player.insideBuildingId === b.id;
      vis.roofGroup.visible = !isInside;

      // Update door swing & barricades
      for (const d of b.doors) {
        const doorGrp = vis.doorMeshes.get(d.id);
        if (doorGrp) {
          const targetRot = d.isOpen ? Math.PI * 0.48 : 0;
          doorGrp.rotation.y = THREE.MathUtils.lerp(doorGrp.rotation.y, targetRot, 0.2);
        }
        const barGrp = vis.barricadeMeshes.get(d.id);
        if (barGrp) {
          barGrp.visible = d.barricadeHp > 0;
        }
      }

      // Update room fog-of-war shrouds (hidden unexplored interiors -> persistently explored!)
      for (const room of b.rooms) {
        const shroud = vis.roomShrouds.get(room.id);
        if (shroud) {
          shroud.visible = isInside && !room.explored;
        }
      }

      // Update container visual state (subtle dim when looted)
      for (const c of b.containers) {
        const mesh = vis.containerMarkers.get(c.id);
        if (mesh) {
          const mat = mesh.material as THREE.MeshStandardMaterial;
          mat.emissive.setHex(c.looted ? 0x000000 : 0x3b2908);
        }
      }
    }
  }

  private createBuildingVisual(b: WorldBuilding): BuildingVisual {
    const root = new THREE.Group();
    root.position.set(b.x, 0, b.z);
    root.rotation.y = b.rotationY;

    const wallTex =
      b.kind === 'hospital'
        ? this.textures.tile
        : b.kind === 'military_base' || b.kind === 'government_facility'
        ? this.textures.steel
        : b.kind === 'keep' || b.kind === 'blacksmith'
        ? this.textures.cobble
        : b.kind === 'house' || b.kind === 'tavern'
        ? this.textures.wood
        : this.textures.brick;

    const wallMat = new THREE.MeshStandardMaterial({
      map: wallTex,
      color: b.damaged ? '#a39a93' : '#e5e7eb',
      roughness: b.kind === 'hospital' ? 0.55 : 0.85,
      metalness: b.kind === 'military_base' ? 0.45 : 0.06,
    });

    const floorMat = new THREE.MeshStandardMaterial({
      map: b.kind === 'hospital' ? this.textures.tile : this.textures.wood,
      roughness: 0.8,
    });

    // Interior floor raised slightly to prevent Z-fighting
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(b.width, b.depth), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0.05;
    floor.receiveShadow = true;
    root.add(floor);

    const wallT = 0.36;
    const h = b.height;
    // Back wall, Left wall, Right wall
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(b.width, h, wallT), wallMat);
    backWall.position.set(0, h / 2, -b.depth / 2);
    backWall.castShadow = true;
    backWall.receiveShadow = true;

    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(wallT, h, b.depth), wallMat);
    leftWall.position.set(-b.width / 2, h / 2, 0);
    leftWall.castShadow = true;

    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(wallT, h, b.depth), wallMat);
    rightWall.position.set(b.width / 2, h / 2, 0);
    rightWall.castShadow = true;

    // Front wall split around central doorway
    const doorWidth = 2.4;
    const sideW = Math.max(1, (b.width - doorWidth) / 2);
    const frontL = new THREE.Mesh(new THREE.BoxGeometry(sideW, h, wallT), wallMat);
    frontL.position.set(-b.width / 2 + sideW / 2, h / 2, b.depth / 2);
    frontL.castShadow = true;
    const frontR = new THREE.Mesh(new THREE.BoxGeometry(sideW, h, wallT), wallMat);
    frontR.position.set(b.width / 2 - sideW / 2, h / 2, b.depth / 2);
    frontR.castShadow = true;
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(doorWidth, h - 2.6, wallT), wallMat);
    lintel.position.set(0, 2.6 + (h - 2.6) / 2, b.depth / 2);
    root.add(backWall, leftWall, rightWall, frontL, frontR, lintel);

    // Interior partition wall if 2+ rooms
    if (b.rooms.length > 1) {
      const partWall = new THREE.Mesh(new THREE.BoxGeometry(wallT, h - 0.2, b.depth * 0.62), wallMat);
      partWall.position.set(0, (h - 0.2) / 2, -b.depth * 0.16);
      root.add(partWall);
    }

    // Location-specific furniture inside building!
    const furnMat = new THREE.MeshStandardMaterial({ color: '#5c4028', roughness: 0.78 });
    const metalMat = new THREE.MeshStandardMaterial({ color: '#64748b', metalness: 0.7, roughness: 0.35 });
    if (b.kind === 'hospital') {
      for (let i = -1; i <= 1; i += 2) {
        const bed = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.7, 1.2), new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.6 }));
        bed.position.set(-b.width * 0.25, 0.4, i * 3.2);
        root.add(bed);
      }
      // Red cross sign above entrance
      const crossMat = new THREE.MeshStandardMaterial({ color: '#dc2626', emissive: '#7f1d1d', emissiveIntensity: 0.4 });
      const c1 = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.45, 0.18), crossMat);
      const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.6, 0.18), crossMat);
      c1.position.set(0, h - 1.2, b.depth / 2 + 0.24);
      c2.position.set(0, h - 1.2, b.depth / 2 + 0.24);
      root.add(c1, c2);
    } else if (b.kind === 'gas_station' || b.kind === 'pit_stop') {
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(b.width * 0.85, 0.4, 5.2), new THREE.MeshStandardMaterial({ color: '#991b1b', roughness: 0.5 }));
      canopy.position.set(0, 4.1, b.depth / 2 + 4.4);
      canopy.castShadow = true;
      root.add(canopy);
      [-3.2, 3.2].forEach((px) => {
        const pump = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.8, 0.7), metalMat);
        pump.position.set(px, 0.9, b.depth / 2 + 4.4);
        root.add(pump);
      });
    } else {
      const table = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.85, 1.4), furnMat);
      table.position.set(-b.width * 0.22, 0.45, -1.5);
      root.add(table);
    }

    // Swinging door + barricade planks
    const doorMeshes = new Map<string, THREE.Group>();
    const barricadeMeshes = new Map<string, THREE.Group>();
    const door = b.doors[0];
    if (door) {
      const hinge = new THREE.Group();
      hinge.position.set(-doorWidth / 2, 0, b.depth / 2);
      const leaf = new THREE.Mesh(
        new THREE.BoxGeometry(doorWidth - 0.12, 2.5, 0.14),
        new THREE.MeshStandardMaterial({ color: '#78350f', roughness: 0.75 })
      );
      leaf.position.set((doorWidth - 0.12) / 2, 1.25, 0);
      leaf.castShadow = true;
      hinge.add(leaf);
      root.add(hinge);
      doorMeshes.set(door.id, hinge);

      const barGrp = new THREE.Group();
      barGrp.position.set(0, 1.1, b.depth / 2 + 0.26);
      [-0.45, 0.25].forEach((by, idx) => {
        const plank = new THREE.Mesh(
          new THREE.BoxGeometry(doorWidth + 0.5, 0.22, 0.1),
          new THREE.MeshStandardMaterial({ color: '#926239', roughness: 0.9 })
        );
        plank.position.y = by;
        plank.rotation.z = idx === 0 ? 0.12 : -0.09;
        barGrp.add(plank);
      });
      barGrp.visible = door.barricadeHp > 0;
      root.add(barGrp);
      barricadeMeshes.set(door.id, barGrp);
    }

    // Interactive Loot Containers inside
    const containerMarkers = new Map<string, THREE.Mesh>();
    for (const c of b.containers) {
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(1.4, 1.1, 0.85),
        new THREE.MeshStandardMaterial({ color: '#92400e', roughness: 0.65, metalness: 0.2 })
      );
      // Convert world coord approx back to building local space
      const dx = c.worldX - b.x;
      const dz = c.worldZ - b.z;
      const cos = Math.cos(-b.rotationY);
      const sin = Math.sin(-b.rotationY);
      box.position.set(dx * cos - dz * sin, 0.6, dx * sin + dz * cos);
      box.castShadow = true;
      root.add(box);
      containerMarkers.set(c.id, box);
    }

    // Unexplored Room Shroud
    const roomShrouds = new Map<string, THREE.Mesh>();
    for (const room of b.rooms) {
      const shroud = new THREE.Mesh(
        new THREE.BoxGeometry(room.width, h - 0.3, room.depth),
        new THREE.MeshBasicMaterial({ color: 0x05070c })
      );
      shroud.position.set(room.offsetX, h / 2, room.offsetZ);
      shroud.visible = false;
      root.add(shroud);
      roomShrouds.set(room.id, shroud);
    }

    // Cutaway Roof Group
    const roofGroup = new THREE.Group();
    const roofMat = new THREE.MeshStandardMaterial({
      color: b.kind === 'house' || b.kind === 'tavern' ? '#4a2e25' : '#334155',
      roughness: 0.82,
    });
    const roofSlab = new THREE.Mesh(new THREE.BoxGeometry(b.width + 0.6, 0.45, b.depth + 0.6), roofMat);
    roofSlab.position.y = h + 0.2;
    roofSlab.castShadow = true;
    roofGroup.add(roofSlab);
    root.add(roofGroup);

    return { root, roofGroup, doorMeshes, barricadeMeshes, roomShrouds, containerMarkers };
  }

  private syncStateToScene(state: NightFallWorldState, elapsed: number) {
    this.currentState = state;
    this.ensureBuildingsSynced(state);

    // 1. Player articulated 3D mesh (rebuilds cleanly if customization changed)
    const pKey = `${state.character.gender}|${state.character.skinTone}|${state.character.hairStyle}|${state.character.hairColor}|${state.character.jacketColor}|${state.character.pantsColor}|${state.character.outfitStyle}|${state.character.backpackStyle}`;
    if (!this.playerRig || this.playerKey !== pKey) {
      if (this.playerRig) this.scene.remove(this.playerRig.root);
      this.playerRig = createHumanoidMesh(
        {
          gender: state.character.gender,
          skinTone: state.character.skinTone,
          hairStyle: state.character.hairStyle,
          hairColor: state.character.hairColor,
          jacketColor: state.character.jacketColor,
          pantsColor: state.character.pantsColor,
          outfitStyle: state.character.outfitStyle,
          backpackStyle: state.character.backpackStyle,
        },
        this.textures.contactShadow
      );
      this.scene.add(this.playerRig.root);
      this.playerKey = pKey;
    }

    const p = state.player;
    this.playerRig.root.position.set(p.x, p.y, p.z);
    this.playerRig.root.rotation.y = p.rotationY;
    this.playerRig.root.visible = p.stance !== 'drive';
    const speed = Math.hypot(p.vx, p.vz);
    animateHumanoid(this.playerRig, {
      speed,
      time: elapsed,
      stance: p.stance,
      attackTime: p.attackAnimTime,
      dead: state.survival.hp <= 0,
    });

    // Flashlight
    this.flashlight.intensity = p.flashlightOn ? 3.8 : 0;
    this.flashlight.position.set(p.x, p.y + 1.45, p.z);
    this.flashlight.target.position.set(
      p.x + Math.sin(p.rotationY) * 10,
      p.y + 0.4,
      p.z + Math.cos(p.rotationY) * 10
    );

    // Campfire
    if (p.campPos) {
      this.campGroup.visible = true;
      this.campGroup.position.set(p.campPos.x, 0, p.campPos.z);
    } else {
      this.campGroup.visible = false;
    }

    // 2. Vehicles
    for (const v of state.vehicles) {
      let rig = this.vehicleRigs.get(v.id);
      if (!rig) {
        rig = createVehicleMesh(v.kind, v.color);
        this.vehicleRigs.set(v.id, rig);
        this.scene.add(rig.group);
      }
      const dist = Math.hypot(v.x - p.x, v.z - p.z);
      rig.group.visible = dist < this.settings.renderDistance + 25;
      rig.group.position.set(v.x, 0, v.z);
      rig.group.rotation.y = v.rotationY;
      rig.headlightLeft.intensity = v.headlightsOn ? 3.5 : 0;
      rig.headlightRight.intensity = v.headlightsOn ? 3.5 : 0;
      for (const w of rig.wheels) {
        w.rotation.x += v.speed * 0.045;
      }
    }

    // 3. Zombies (with distance-based LOD / render suspension)
    const activeZIds = new Set<string>();
    let visibleZombies = 0;
    for (const z of state.zombies) {
      activeZIds.add(z.id);
      let entry = this.zombieRigs.get(z.id);
      if (!entry) {
        const jacket =
          z.kind === 'hospital_hazmat'
            ? '#ca8a04'
            : z.kind === 'military_armored'
            ? '#3f4d36'
            : z.kind === 'boss_abomination'
            ? '#450a0a'
            : '#475569';
        const rig = createHumanoidMesh(
          {
            gender: 'male',
            skinTone: '#7c8b78',
            hairColor: '#1e293b',
            jacketColor: jacket,
            pantsColor: '#1e242c',
            isZombie: true,
            zombieKind: z.kind,
          },
          this.textures.contactShadow
        );
        entry = { rig, kind: z.kind };
        this.zombieRigs.set(z.id, entry);
        this.scene.add(rig.root);
      }
      const dist = Math.hypot(z.x - p.x, z.z - p.z);
      const inRange = dist < this.settings.renderDistance;
      entry.rig.root.visible = inRange;
      if (inRange) {
        visibleZombies++;
        entry.rig.root.position.set(z.x, z.y, z.z);
        entry.rig.root.rotation.y = z.rotationY;
        animateHumanoid(entry.rig, {
          speed: z.state === 'pursue' || z.state === 'flank' ? z.speed : z.state === 'wander' ? 1.1 : 0,
          time: elapsed,
          stance: 'stand',
          isZombie: true,
          dead: z.state === 'dead',
          ragdollTime: z.ragdollTime,
        });
      }
    }
    for (const [id, entry] of this.zombieRigs) {
      if (!activeZIds.has(id)) {
        this.scene.remove(entry.rig.root);
        this.zombieRigs.delete(id);
      }
    }

    // Target lock ring
    if (p.lockedTargetId) {
      const target = state.zombies.find((z) => z.id === p.lockedTargetId && z.state !== 'dead');
      if (target) {
        this.targetRing.visible = true;
        this.targetRing.position.set(target.x, 0.08, target.z);
        this.targetRing.rotation.z = elapsed * 2.2;
      } else {
        this.targetRing.visible = false;
      }
    } else {
      this.targetRing.visible = false;
    }

    // 4. NPCs
    for (const n of state.npcs) {
      let rig = this.npcRigs.get(n.id);
      if (!rig) {
        rig = createHumanoidMesh(
          {
            gender: n.gender,
            skinTone: n.skinTone,
            hairColor: n.hairColor,
            jacketColor: n.jacketColor,
            pantsColor: '#1e293b',
            hairStyle: n.gender === 'female' ? 'shoulder' : 'short',
            backpackStyle: 'sling',
          },
          this.textures.contactShadow
        );
        this.npcRigs.set(n.id, rig);
        this.scene.add(rig.root);
      }
      const dist = Math.hypot(n.x - p.x, n.z - p.z);
      rig.root.visible = dist < this.settings.renderDistance;
      if (rig.root.visible) {
        rig.root.position.set(n.x, 0, n.z);
        rig.root.rotation.y = n.rotationY;
        animateHumanoid(rig, {
          speed: n.activity === 'patrol' ? 1.8 : 0,
          time: elapsed,
          stance: 'stand',
        });
      }
    }

    // 5. Day/Night, Season, Weather & Indoor No-Fog Rule!
    const hour = (state.time.inGameSeconds / 3600) % 24;
    const sunAngle = ((hour - 6) / 24) * Math.PI * 2;
    const sunElev = Math.sin(sunAngle);
    const daylight = THREE.MathUtils.clamp((sunElev + 0.22) / 1.15, 0.08, 1);

    this.sunLight.position.set(
      p.x + Math.cos(sunAngle) * 48,
      Math.max(10, sunElev * 56),
      p.z + Math.sin(sunAngle) * 32
    );
    this.sunLight.target.position.set(p.x, 0, p.z);
    this.sunLight.intensity = 0.35 + daylight * 1.45;
    this.sunLight.color.setHex(daylight < 0.3 ? 0x8ea8db : daylight < 0.55 ? 0xffb77a : 0xfff0d6);

    const w = state.time.weather;
    const targetSky =
      daylight < 0.25
        ? '#0a0f1c'
        : w === 'fog' || w === 'storm'
        ? '#2a3340'
        : state.time.season === 'winter'
        ? '#58697d'
        : '#3c5c7d';
    _cSky.set(targetSky).multiplyScalar(0.35 + daylight * 0.65);
    (this.scene.background as THREE.Color).lerp(_cSky, 0.05);
    this.fog.color.copy(this.scene.background as THREE.Color);

    // NO FOG INSIDE BUILDINGS!
    const inside = Boolean(p.insideBuildingId);
    const outdoorFog =
      w === 'fog' ? 0.028 : w === 'storm' ? 0.017 : w === 'rain' || w === 'snow' ? 0.012 : 0.0052;
    const targetFogDensity = inside ? 0.0001 : outdoorFog;
    this.fog.density = THREE.MathUtils.lerp(this.fog.density, targetFogDensity, 0.14);

    this.hemiLight.intensity = inside ? 0.95 : 0.35 + daylight * 0.55;
    _cGround.set(state.time.season === 'winter' ? '#64748b' : '#3a342c');
    this.hemiLight.groundColor.copy(_cGround);

    // Weather particles follow player outdoors
    const showPrecip = !inside && (w === 'rain' || w === 'storm' || w === 'snow');
    this.weatherPoints.visible = showPrecip;
    if (showPrecip) {
      this.weatherPoints.position.set(p.x, 0, p.z);
      const ptsMat = this.weatherPoints.material as THREE.PointsMaterial;
      ptsMat.color.setHex(w === 'snow' ? 0xe2e8f0 : 0x93c5fd);
      ptsMat.size = w === 'snow' ? 0.28 : 0.15;
      const arr = this.weatherPoints.geometry.attributes.position as THREE.BufferAttribute;
      const fallSpeed = w === 'snow' ? 0.08 : 0.45;
      for (let i = 0; i < arr.count; i++) {
        let py = arr.getY(i) - fallSpeed;
        if (py < 0) py = 23;
        arr.setY(i, py);
      }
      arr.needsUpdate = true;
    }

    // Subtle water ripple shimmer
    this.waterMesh.position.y = 0.15 + Math.sin(elapsed * 1.8) * 0.02;

    // 6. Smooth Camera Follow + Zoom + Binoculars
    if (this.menuOrbitMode) {
      const a = elapsed * 0.11;
      _v3A.set(Math.cos(a) * 26, 14, Math.sin(a) * 26);
      this.camera.position.lerp(_v3A, 0.03);
      this.camera.lookAt(0, 1.5, -4);
    } else {
      const zoom = this.settings.cameraZoom * (p.binocularsActive ? 0.58 : p.stance === 'drive' ? 1.28 : 1.0);
      const dist = 19 * zoom;
      const height = 16.5 * zoom;
      _v3A.set(
        p.x + Math.sin(this.cameraYaw) * dist,
        p.y + height,
        p.z + Math.cos(this.cameraYaw) * dist
      );
      this.camera.position.lerp(_v3A, 0.14);
      _v3B.set(p.x, p.y + 1.2, p.z);
      this.camera.lookAt(_v3B);
    }

    diagnostics.updateTelemetry({
      activeZombies: visibleZombies,
      activeChunks: Math.max(1, Math.round(this.settings.renderDistance / 30)),
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
    });
  }

  getCameraYaw(): number {
    return this.cameraYaw;
  }

  adjustCameraYaw(delta: number) {
    this.cameraYaw += delta;
  }

  setMenuOrbitMode(enabled: boolean) {
    this.menuOrbitMode = enabled;
  }

  setSuspended(paused: boolean) {
    this.suspended = paused;
  }

  updateSettings(next: GraphicsSettings) {
    const texChanged = next.textureQuality !== this.settings.textureQuality;
    this.settings = next;
    this.assets.setVolume(next.masterVolume);
    this.camera.far = Math.max(120, next.renderDistance + 80);
    this.camera.updateProjectionMatrix();
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && next.shadowQuality !== 'off';
    this.sunLight.castShadow = this.renderer.shadowMap.enabled;
    if (texChanged) {
      this.textures = this.assets.buildTextures(
        next.textureQuality,
        this.renderer.capabilities.getMaxAnisotropy()
      );
    }
  }

  captureThumbnail(): string | undefined {
    try {
      this.renderer.render(this.scene, this.camera);
      return this.renderer.domElement.toDataURL('image/jpeg', 0.58);
    } catch {
      return undefined;
    }
  }

  private handleResize = () => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (status === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private startLoop() {
    const tick = () => {
      if (this.disposed) return;

      const now = performance.now();
      const targetMinDt = this.settings.fpsTarget === 30 ? 31 : 0;
      if (targetMinDt > 0 && now - this.lastTickTime < targetMinDt && !this.isSoftwareGl) {
        this.frameId = requestAnimationFrame(tick);
        return;
      }

      const dt = Math.min(0.08, this.clock.getDelta() || 0.016);
      const elapsed = this.clock.elapsedTime;
      this.lastTickTime = now;

      if (!this.suspended) {
        const nextState = this.onFrameCallback ? this.onFrameCallback(dt) : this.currentState;
        if (nextState) {
          this.syncStateToScene(nextState, elapsed);
        }
        this.renderer.render(this.scene, this.camera);
      }

      this.fpsAccum += dt;
      this.fpsFrames++;
      if (this.fpsAccum >= 0.75) {
        this.currentFps = Math.round(this.fpsFrames / this.fpsAccum);
        const frameTimeMs = (this.fpsAccum / this.fpsFrames) * 1000;
        const cpuEst = Math.min(98, Math.round((frameTimeMs / 16.6) * 28));
        diagnostics.updateTelemetry({
          fps: this.currentFps,
          frameTimeMs,
          cpuLoadEstimatePct: cpuEst,
        });
        // Adaptive rendering recovery if frame rate dips on mobile
        if (this.settings.adaptiveRendering && this.currentFps < 22 && this.settings.renderDistance > 80) {
          this.settings.renderDistance = Math.max(75, this.settings.renderDistance - 15);
        }
        this.fpsAccum = 0;
        this.fpsFrames = 0;
      }

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.afterDraw(tick);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    this.assets.disposeTextures();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
