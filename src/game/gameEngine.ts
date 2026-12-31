import * as THREE from 'three';
import { GameAudioEngine } from './audio';
import {
  createArticulatedHumanoid,
  loadCustomGlbAvatar,
  loadGlbAvatarFromUrl,
  updateHumanoidAnimation,
  type ArticulatedHumanoid,
} from './characters';
import {
  findNearestHKLocation,
  haversineMeters,
  HK_LOCATIONS,
  latLngToLocalMeters,
  localMetersToLatLng,
} from './hkGeography';
import { HKLandsD3DTiles } from './hkLandsDTiles';
import { createProceduralTextures, type ProceduralTextures } from './textures';
import type {
  ActiveMission,
  CameraMode,
  GameHudState,
  MinimapBlip,
  MissionType,
  PlayerMode,
  TouchInputState,
  WeatherTimeMode,
} from './types';
import { createVehicleVisual, type VehicleVisual } from './vehicles';

interface TrafficCar {
  id: string;
  mode: 'taxi' | 'supercar' | 'bus';
  visual: VehicleVisual;
  x: number;
  y: number;
  z: number;
  heading: number;
  speed: number;
  turnTimer: number;
}

interface PoliceCar {
  id: string;
  visual: VehicleVisual;
  x: number;
  y: number;
  z: number;
  heading: number;
  speed: number;
  ramCooldown: number;
}

interface StreetPedestrian {
  id: string;
  rig: ArticulatedHumanoid;
  x: number;
  y: number;
  z: number;
  heading: number;
  speed: number;
  phase: number;
  fleeTimer: number;
  wanderTimer: number;
  hitCooldown: number;
}

const SAVE_KEY = 'hk2026_landsd_gta_v2';

// Reusable math objects (zero per-frame GC)
const _camTarget = new THREE.Vector3();
const _lookTarget = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class HK2026GameEngine {
  private container: HTMLElement;
  private onHudUpdate: (state: GameHudState) => void;

  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private keyLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private headlight: THREE.SpotLight;
  private textures: ProceduralTextures;
  private landsD: HKLandsD3DTiles;
  private audio: GameAudioEngine;

  // Real WGS84 ENU Anchor (1 world unit = 1 real meter!)
  private anchorLat = HK_LOCATIONS[0].lat;
  private anchorLng = HK_LOCATIONS[0].lng;
  private approxGroundY = HK_LOCATIONS[0].approxGroundY;
  private groundLocked = false;

  // Player Mode & Visuals
  private mode: PlayerMode = 'foot';
  private weather: WeatherTimeMode = 'day';
  private cameraMode: CameraMode = 'thirdPerson';

  private footRig: ArticulatedHumanoid;
  private customAvatarName: string | null = null;
  private playerVehicle: VehicleVisual | null = null;
  private parkedCar: {
    mode: PlayerMode;
    visual: VehicleVisual;
    x: number;
    y: number;
    z: number;
    heading: number;
  } | null = null;

  // Player Kinematics (local meters relative to anchorLat/anchorLng)
  private px = 0;
  private py = 5.0;
  private pz = 0;
  private vy = 0;
  private heading = HK_LOCATIONS[0].heading;
  private speed = 0;
  private lateralVel = 0;
  private steerAngle = 0;
  private walkPhase = 0;

  // GTA Third-Person Orbit Camera state (mouse drag look-around + scroll zoom!)
  private camYawOffset = 0;
  private camPitch = 0.24;
  private camZoom = 1.0;
  private isDraggingCam = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

  // GTA Stats
  private cash = 2800;
  private hp = 100;
  private armor = 100;
  private nitro = 100;
  private wantedStars = 0;
  private wantedHeat = 0;
  private bustedTimer = 0;
  private freezeTimer = 0;
  private completedJobs = 0;
  private collisionCooldown = 0;
  private speedTrapCooldown = 0;

  // Dynamic Entities on Real Hong Kong LandsD Streets
  private pedestrians: StreetPedestrian[] = [];
  // Bundled Mixamo/Blender GLB pedestrian rigs (public/models/pedestrians/),
  // loaded once and reused across respawns; null until loaded / on failure.
  private pedGlbPool: (ArticulatedHumanoid | null)[] = Array(18).fill(null);
  private traffic: TrafficCar[] = [];
  private police: PoliceCar[] = [];

  // Mission Waypoint Beacon & Pay'n'Spray Respray Garage Beacon
  private activeMission: ActiveMission | null = null;
  private beaconGroup: THREE.Group;
  private beaconBeam: THREE.Mesh;
  private beaconRing: THREE.Mesh;

  private resprayGroup: THREE.Group;
  private resprayX = 65;
  private resprayZ = 25;
  private resprayY = 5;

  // Ambient Victoria Harbour water & Rain particles
  private waterMesh: THREE.Mesh;
  private rainPoints: THREE.Points;

  // Status banner
  private statusBanner: GameHudState['statusBanner'] = null;
  private bannerTimer = 0;

  // Input state
  private keys = new Set<string>();
  private touchInput: TouchInputState = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    handbrake: false,
    boost: false,
  };

  // Loop management
  private frameId = 0;
  private disposed = false;
  private lastTime = performance.now();
  private elapsed = 0;
  private hudEmitAccum = 0;
  private contextLost = false;

  constructor(container: HTMLElement, onHudUpdate: (state: GameHudState) => void) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.loadSave();

    this.isSoftwareGl = detectSoftwareWebGL();
    this.audio = new GameAudioEngine();

    // PS2 look (reference: @unemployed_corp cutscene style): no anti-aliasing,
    // 1x pixel ratio + pixelated upscale, flat colours, chunky shadows.
    this.renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.setPixelRatio(1);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.BasicShadowMap;
    this.renderer.setSize(
      container.clientWidth || window.innerWidth,
      container.clientHeight || window.innerHeight
    );

    container.innerHTML = '';
    this.renderer.domElement.style.imageRendering = 'pixelated';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();

    // Camera (far plane 6000m so entire real Hong Kong skyline & Victoria Peak stay visible!)
    this.camera = new THREE.PerspectiveCamera(
      58,
      (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight),
      0.3,
      6000
    );

    // Balanced outdoor lighting rig
    this.hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x334155, 0.92);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff7e6, 1.8);
    this.keyLight.position.set(140, 260, 110);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(512, 512);
    this.keyLight.shadow.camera.left = -90;
    this.keyLight.shadow.camera.right = 90;
    this.keyLight.shadow.camera.top = 90;
    this.keyLight.shadow.camera.bottom = -90;
    this.keyLight.shadow.camera.near = 10;
    this.keyLight.shadow.camera.far = 520;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.02;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    // Night vehicle headlight spotlight (tracks player forward)
    this.headlight = new THREE.SpotLight(0xfffbeb, 0, 95, Math.PI / 5, 0.45, 1.2);
    this.scene.add(this.headlight);
    this.scene.add(this.headlight.target);

    this.textures = createProceduralTextures(this.renderer.capabilities.getMaxAnisotropy());

    // 1. Official 2026 Hong Kong Lands Department 3D Visualisation Map (full territory!)
    this.landsD = new HKLandsD3DTiles(this.renderer, this.camera, this.anchorLat, this.anchorLng);
    this.scene.add(this.landsD.group);

    // 2. Large Victoria Harbour Water Safety Plane beneath the 3D Tileset
    const waterGeo = new THREE.PlaneGeometry(14000, 14000);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x0b4b66,
      roughness: 0.18,
      metalness: 0.65,
    });
    this.waterMesh = new THREE.Mesh(waterGeo, waterMat);
    this.waterMesh.position.y = -2.2;
    this.scene.add(this.waterMesh);

    // 3. Articulated GTA Third-Person Protagonist (starts standing right on Connaught Road Central!)
    this.footRig = createArticulatedHumanoid(this.textures.contactShadow, true);
    this.footRig.root.position.set(this.px, this.py, this.pz);
    this.footRig.root.rotation.y = this.heading;
    this.scene.add(this.footRig.root);

    // 4. Park Player's Iconic Hong Kong Red Taxi 4.5m in front of them — press F to drive!
    const starterTaxi = createVehicleVisual('taxi', this.textures);
    const tx = this.px + Math.sin(this.heading) * 5.2;
    const tz = this.pz + Math.cos(this.heading) * 5.2;
    starterTaxi.root.position.set(tx, this.py, tz);
    starterTaxi.root.rotation.y = this.heading;
    this.scene.add(starterTaxi.root);
    this.parkedCar = {
      mode: 'taxi',
      visual: starterTaxi,
      x: tx,
      y: this.py,
      z: tz,
      heading: this.heading,
    };

    // 5. Mission Golden Sky-Beacon
    this.beaconGroup = new THREE.Group();
    this.beaconBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(2.2, 4.8, 220, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0.34,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    this.beaconBeam.position.y = 110;
    this.beaconRing = new THREE.Mesh(
      new THREE.RingGeometry(4.5, 6.4, 28),
      new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide })
    );
    this.beaconRing.rotation.x = -Math.PI / 2;
    this.beaconRing.position.y = 0.35;
    this.beaconGroup.add(this.beaconBeam, this.beaconRing);
    this.beaconGroup.visible = false;
    this.scene.add(this.beaconGroup);

    // 6. Pay'n'Spray 洗底車房 Ring
    this.resprayGroup = new THREE.Group();
    const rpRing = new THREE.Mesh(
      new THREE.TorusGeometry(6.5, 0.4, 10, 28),
      new THREE.MeshStandardMaterial({
        color: 0x10b981,
        emissive: 0x059669,
        emissiveIntensity: 1.2,
      })
    );
    rpRing.rotation.x = Math.PI / 2;
    rpRing.position.y = 0.45;
    const rpBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(1.4, 3.2, 42, 12, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x10b981,
        transparent: true,
        opacity: 0.22,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    rpBeam.position.y = 21;
    this.resprayGroup.add(rpRing, rpBeam);
    this.resprayGroup.position.set(this.resprayX, this.resprayY, this.resprayZ);
    this.scene.add(this.resprayGroup);

    // 7. Rain Particle System
    const rainCount = 850;
    const rainArr = new Float32Array(rainCount * 3);
    for (let i = 0; i < rainCount; i++) {
      rainArr[i * 3] = (Math.random() - 0.5) * 110;
      rainArr[i * 3 + 1] = Math.random() * 55;
      rainArr[i * 3 + 2] = (Math.random() - 0.5) * 110;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rainArr, 3));
    this.rainPoints = new THREE.Points(
      rainGeo,
      new THREE.PointsMaterial({ color: 0xdbeafe, size: 0.35, transparent: true, opacity: 0.55 })
    );
    this.rainPoints.visible = false;
    this.rainPoints.frustumCulled = false;
    this.scene.add(this.rainPoints);

    // 8. Spawn 18 Animated Hong Kong Street Pedestrians & 10 Live Hong Kong AI Traffic Vehicles!
    this.spawnPedestriansAroundPlayer();
    this.spawnTrafficAroundPlayer();
    // Swap code-built dolls for the bundled Blender/Mixamo GLB models
    // (player + 18 pedestrians) as soon as they finish loading.
    void this.loadBundledModels();

    // 9. Apply Real Daylight Atmosphere (shows off LandsD 2026 photogrammetry at full crispness!)
    this.setWeather('day');

    // Bind Controls & Mouse Drag GTA Orbit Camera
    const dom = this.renderer.domElement;
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    dom.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    dom.addEventListener('wheel', this.handleWheel, { passive: true });
    dom.addEventListener('webglcontextlost', this.handleContextLost);
    dom.addEventListener('webglcontextrestored', this.handleContextRestored);

    // Initial GTA third-person camera behind protagonist overlooking real Central IFC & Red Taxi
    this.camera.position.set(this.px - Math.sin(this.heading) * 6.5, this.py + 3.2, this.pz - Math.cos(this.heading) * 6.5);
    this.camera.lookAt(this.px + Math.sin(this.heading) * 10, this.py + 1.5, this.pz + Math.cos(this.heading) * 10);

    this.emitHud();
    this.showBanner(
      '地政總署 2026 真實香港・GTA 第三人稱',
      '左鍵拖曳環視 · WASD 步行 · 前方紅的按 F 上車出發',
      'info',
      5.0
    );
    this.startLoop();
  }

  private loadSave() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as { cash?: number; completedJobs?: number };
      if (typeof parsed.cash === 'number' && Number.isFinite(parsed.cash)) this.cash = parsed.cash;
      if (typeof parsed.completedJobs === 'number') this.completedJobs = parsed.completedJobs;
    } catch {
      // ignore
    }
  }

  private saveProgress() {
    try {
      localStorage.setItem(
        SAVE_KEY,
        JSON.stringify({ cash: Math.round(this.cash), completedJobs: this.completedJobs })
      );
    } catch {
      // ignore
    }
  }

  private spawnPedestriansAroundPlayer() {
    for (const ped of this.pedestrians) {
      this.scene.remove(ped.rig.root);
    }
    this.pedestrians = [];

    const count = 18;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
      const dist = 10 + Math.random() * 52;
      const x = this.px + Math.cos(ang) * dist;
      const z = this.pz + Math.sin(ang) * dist;
      const rig =
        this.pedGlbPool[i] ??
        createArticulatedHumanoid(this.textures.contactShadow, false, i);
      rig.root.position.set(x, this.py, z);
      const heading = Math.random() * Math.PI * 2;
      rig.root.rotation.y = heading;
      this.scene.add(rig.root);

      this.pedestrians.push({
        id: `ped-${i}`,
        rig,
        x,
        y: this.py,
        z,
        heading,
        speed: 1.5 + Math.random() * 1.1,
        phase: Math.random() * Math.PI * 2,
        fleeTimer: 0,
        wanderTimer: 2 + Math.random() * 5,
        hitCooldown: 0,
      });
    }
  }

  private spawnTrafficAroundPlayer() {
    for (const t of this.traffic) {
      this.scene.remove(t.visual.root);
    }
    this.traffic = [];

    const modes: ('taxi' | 'supercar' | 'bus')[] = [
      'taxi',
      'taxi',
      'bus',
      'supercar',
      'taxi',
      'bus',
      'taxi',
      'supercar',
      'taxi',
      'taxi',
    ];
    const colors = [undefined, undefined, 0xb91c1c, 0x38bdf8, undefined, 0xd97706, undefined, 0xf59e0b, undefined, undefined];

    for (let i = 0; i < modes.length; i++) {
      const ang = (i / modes.length) * Math.PI * 2;
      const dist = 24 + Math.random() * 68;
      const x = this.px + Math.cos(ang) * dist;
      const z = this.pz + Math.sin(ang) * dist;
      const visual = createVehicleVisual(modes[i], this.textures, colors[i]);
      const heading = this.heading + (i % 2 === 0 ? 0 : Math.PI);
      visual.root.position.set(x, this.py, z);
      visual.root.rotation.y = heading;
      this.scene.add(visual.root);

      this.traffic.push({
        id: `tr-${i}`,
        mode: modes[i],
        visual,
        x,
        y: this.py,
        z,
        heading,
        speed: modes[i] === 'bus' ? 8.5 : modes[i] === 'supercar' ? 14 : 11,
        turnTimer: 3 + Math.random() * 5,
      });
    }
  }

  /**
   * Loads the bundled Blender/Mixamo models shipped in public/models/:
   * the Hong Kong PS2-style protagonist as default player and hk-01..18 as the
   * 18 street pedestrians. Each GLB embeds 21 Mixamo clips (idle/walk/run
   * drive locomotion). Code-built dolls stay as fallback if a file fails.
   */
  private async loadBundledModels() {
    const base = import.meta.env.BASE_URL || '/';
    const playerUrl = `${base}models/player/hk-protagonist.glb`;
    try {
      const rig = await loadGlbAvatarFromUrl(playerUrl, this.textures.contactShadow);
      if (!this.customAvatarName) {
        if (this.mode === 'foot') this.scene.remove(this.footRig.root);
        this.footRig = rig;
        this.customAvatarName = 'hk-protagonist (PS2)';
        if (this.mode === 'foot') {
          this.footRig.root.position.set(this.px, this.py, this.pz);
          this.footRig.root.rotation.y = this.heading;
          this.scene.add(this.footRig.root);
        }
        this.emitHud();
      }
    } catch {
      // Keep the code-built protagonist as fallback.
    }

    await Promise.allSettled(
      this.pedGlbPool.map(async (_, i) => {
        const n = String(i + 1).padStart(2, '0');
        const rig = await loadGlbAvatarFromUrl(
          `${base}models/pedestrians/hk-${n}.glb`,
          this.textures.contactShadow,
          1.68 + (i % 5) * 0.04
        );
        this.pedGlbPool[i] = rig;
        const ped = this.pedestrians[i];
        if (ped && ped.rig !== rig) {
          rig.root.position.copy(ped.rig.root.position);
          rig.root.rotation.copy(ped.rig.root.rotation);
          this.scene.remove(ped.rig.root);
          ped.rig = rig;
          this.scene.add(rig.root);
        }
      })
    );
  }

  /**
   * Lets the user import ANY Mixamo or Blender rigged .glb file as their playable third-person avatar!
   */
  public async importCustomAvatar(file: File) {
    this.audio.unlock();
    try {
      const newRig = await loadCustomGlbAvatar(file, this.textures.contactShadow);
      if (this.mode === 'foot') {
        this.scene.remove(this.footRig.root);
      }
      this.footRig = newRig;
      this.customAvatarName = file.name.replace(/\.glb$/i, '');
      if (this.mode === 'foot') {
        this.footRig.root.position.set(this.px, this.py, this.pz);
        this.footRig.root.rotation.y = this.heading;
        this.scene.add(this.footRig.root);
      }
      this.showBanner('已載入 Mixamo / Blender 人物', file.name, 'mission', 3.5);
      this.emitHud();
    } catch {
      this.showBanner('GLB 載入失敗', '請確認檔案為有效 .glb 模型（可由 Mixamo / Blender 匯出）', 'wanted', 3.5);
    }
  }

  public setTouchInput(partial: Partial<TouchInputState>) {
    this.audio.unlock();
    Object.assign(this.touchInput, partial);
  }

  public setWeather(w: WeatherTimeMode) {
    this.weather = w;
    this.landsD.setWeatherTint(w);
    this.rainPoints.visible = w === 'rain';

    if (w === 'day') {
      this.scene.background = new THREE.Color(0x9bc9e8);
      this.scene.fog = new THREE.FogExp2(0xa8d3ee, 0.0011); // PS2 draw-distance haze
      this.keyLight.color.setHex(0xfff9eb);
      this.keyLight.intensity = 1.9;
      this.hemiLight.color.setHex(0xe0f2fe);
      this.hemiLight.groundColor.setHex(0x475569);
      this.hemiLight.intensity = 0.95;
      this.headlight.intensity = 0;
      this.renderer.toneMappingExposure = 1.06;
    } else if (w === 'sunset') {
      this.scene.background = new THREE.Color(0xd98a5f);
      this.scene.fog = new THREE.FogExp2(0xc47a5a, 0.00048);
      this.keyLight.color.setHex(0xff9f5a);
      this.keyLight.intensity = 1.7;
      this.hemiLight.color.setHex(0xfdba74);
      this.hemiLight.groundColor.setHex(0x1e293b);
      this.hemiLight.intensity = 0.8;
      this.headlight.intensity = 1.5;
      this.renderer.toneMappingExposure = 1.08;
    } else if (w === 'night') {
      this.scene.background = new THREE.Color(0x070d1a);
      this.scene.fog = new THREE.FogExp2(0x0b1529, 0.00058);
      this.keyLight.color.setHex(0x60a5fa);
      this.keyLight.intensity = 0.95;
      this.hemiLight.color.setHex(0x3b82f6);
      this.hemiLight.groundColor.setHex(0x0f172a);
      this.hemiLight.intensity = 0.65;
      this.headlight.intensity = 6.5;
      this.renderer.toneMappingExposure = 1.18;
    } else {
      this.scene.background = new THREE.Color(0x334155);
      this.scene.fog = new THREE.FogExp2(0x3b4a5e, 0.00088);
      this.keyLight.color.setHex(0xcbd5e1);
      this.keyLight.intensity = 1.15;
      this.hemiLight.color.setHex(0x94a3b8);
      this.hemiLight.groundColor.setHex(0x1e293b);
      this.hemiLight.intensity = 0.85;
      this.headlight.intensity = 2.5;
      this.renderer.toneMappingExposure = 1.04;
    }
    this.emitHud();
  }

  public cycleCameraMode() {
    const order: CameraMode[] = ['thirdPerson', 'shoulder', 'wide', 'top'];
    this.cameraMode = order[(order.indexOf(this.cameraMode) + 1) % order.length];
    this.camYawOffset = 0;
    this.emitHud();
  }

  public setPlayerMode(nextMode: PlayerMode) {
    this.audio.unlock();
    if (this.mode === nextMode) return;

    // Remove previous visual
    if (this.mode === 'foot') {
      this.scene.remove(this.footRig.root);
    } else if (this.playerVehicle) {
      this.scene.remove(this.playerVehicle.root);
      this.playerVehicle = null;
    }

    this.mode = nextMode;
    this.speed = 0;
    this.vy = 0;

    if (nextMode === 'foot') {
      this.footRig.root.position.set(this.px, this.py, this.pz);
      this.footRig.root.rotation.set(0, this.heading, 0);
      this.scene.add(this.footRig.root);
      this.showBanner('步行模式 (GTA 第三人稱)', '走近任何車輛按 F 即可搶車／上車', 'info', 2.4);
    } else {
      this.playerVehicle = createVehicleVisual(nextMode, this.textures);
      if (nextMode === 'fly') {
        this.py += 24;
      }
      this.playerVehicle.root.position.set(this.px, this.py, this.pz);
      this.playerVehicle.root.rotation.set(0, this.heading, 0);
      this.scene.add(this.playerVehicle.root);
      this.showBanner(this.playerVehicle.labelZh, '已切換載具', 'info', 2.2);
    }
    this.emitHud();
  }

  public toggleMute() {
    this.audio.unlock();
    this.audio.setMuted(!this.audio.isMuted());
    this.emitHud();
  }

  public honkOrAction() {
    this.audio.unlock();
    this.audio.playHorn();
    // Scare nearby Hong Kong pedestrians!
    for (const ped of this.pedestrians) {
      const d = Math.hypot(ped.x - this.px, ped.z - this.pz);
      if (d < 22) {
        ped.fleeTimer = 5.0;
        ped.heading = Math.atan2(ped.x - this.px, ped.z - this.pz);
      }
    }
  }

  /**
   * Teleports directly to ANY real 2026 Hong Kong district and re-anchors the official LandsD 3D Tileset!
   */
  public teleportToLocation(locationId: string) {
    this.audio.unlock();
    const loc = HK_LOCATIONS.find((l) => l.id === locationId);
    if (!loc) return;

    this.anchorLat = loc.lat;
    this.anchorLng = loc.lng;
    this.approxGroundY = loc.approxGroundY;
    this.groundLocked = false;
    this.landsD.setAnchor(this.anchorLat, this.anchorLng);

    this.px = 0;
    this.pz = 0;
    this.py = this.mode === 'fly' ? loc.approxGroundY + 55 : loc.approxGroundY + 1.5;
    this.vy = 0;
    this.speed = 0;
    this.heading = loc.heading;
    this.camYawOffset = 0;

    // Relocate parked starter taxi beside player when on foot
    if (this.parkedCar) {
      this.parkedCar.x = Math.sin(this.heading) * 5.2;
      this.parkedCar.z = Math.cos(this.heading) * 5.2;
      this.parkedCar.y = this.approxGroundY;
      this.parkedCar.heading = this.heading;
      this.parkedCar.visual.root.position.set(this.parkedCar.x, this.parkedCar.y, this.parkedCar.z);
    }

    // Reposition respray garage nearby
    this.resprayX = 58;
    this.resprayZ = 22;
    this.resprayY = loc.approxGroundY;
    this.resprayGroup.position.set(this.resprayX, this.resprayY, this.resprayZ);

    // Respawn pedestrians & traffic smoothly in the new Hong Kong district!
    this.spawnPedestriansAroundPlayer();
    this.spawnTrafficAroundPlayer();

    // Clear faraway police so fresh pursuit spawns locally if wanted
    for (const p of this.police) this.scene.remove(p.visual.root);
    this.police = [];

    this.showBanner(loc.nameZh, `${loc.districtZh} · 正載入地政總署實景 3D 路面`, 'info', 3.4);
    this.emitHud();
  }

  public startMission(type: MissionType) {
    this.audio.unlock();
    const curLatLng = localMetersToLatLng(this.px, this.pz, this.anchorLat, this.anchorLng);

    // Choose real HK destinations within fun driving distance (400m..3500m)
    const nearby = HK_LOCATIONS.filter((l) => {
      const d = haversineMeters(curLatLng.lat, curLatLng.lng, l.lat, l.lng);
      return d > 250 && d < 5500;
    });
    const dest =
      nearby[Math.floor(Math.random() * nearby.length)] ||
      HK_LOCATIONS[(Math.floor(Math.random() * 6) + 1) % HK_LOCATIONS.length];

    // Pickup point 90m ahead of player along current district
    const pickupLatLng = localMetersToLatLng(
      this.px + Math.sin(this.heading) * 75,
      this.pz + Math.cos(this.heading) * 75,
      this.anchorLat,
      this.anchorLng
    );

    const dist = Math.round(haversineMeters(curLatLng.lat, curLatLng.lng, dest.lat, dest.lng));
    const isDelivery = type === 'delivery';
    const maxTime = isDelivery ? Math.max(75, Math.round(dist / 18)) : Math.max(95, Math.round(dist / 14));
    const baseReward = isDelivery ? Math.round(1400 + dist * 0.9) : Math.round(520 + dist * 0.65);

    this.activeMission = {
      id: `m-${Date.now()}`,
      type,
      titleZh: isDelivery ? '2026 極速跨區快遞' : '紅的接單載客 (HK$29 起錶)',
      stage: isDelivery ? 'dropoff' : 'pickup',
      pickupNameZh: '前方街口乘客',
      dropoffNameZh: dest.nameZh,
      targetLat: isDelivery ? dest.lat : pickupLatLng.lat,
      targetLng: isDelivery ? dest.lng : pickupLatLng.lng,
      dropoffLat: dest.lat,
      dropoffLng: dest.lng,
      fareMeter: isDelivery ? 0 : 29,
      baseReward,
      timeLeft: maxTime,
      maxTime,
      distanceMeters: dist,
    };

    this.audio.playChime('pickup');
    this.showBanner(
      this.activeMission.titleZh,
      isDelivery ? `直送 ${dest.nameZh}（${dist}m）` : `先到前方金色光柱接客 → ${dest.nameZh}`,
      'mission',
      3.8
    );
    this.emitHud();
  }

  public cancelMission() {
    this.activeMission = null;
    this.beaconGroup.visible = false;
    this.emitHud();
  }

  public triggerWantedBoost() {
    this.audio.unlock();
    this.addWantedHeat(25, '挑釁香港警方・EU 衝鋒車出動！');
  }

  // Classic GTA Enter / Exit / Hijack (`F`)
  public interactVehicle() {
    this.audio.unlock();
    if (this.freezeTimer > 0) return;

    // Currently driving/flying -> Exit onto street in Third-Person On-Foot Mode!
    if (this.mode !== 'foot') {
      if (this.mode === 'fly') {
        this.setPlayerMode('foot');
        return;
      }
      if (this.parkedCar) {
        this.scene.remove(this.parkedCar.visual.root);
      }
      if (this.playerVehicle) {
        this.parkedCar = {
          mode: this.mode,
          visual: this.playerVehicle,
          x: this.px,
          y: this.py,
          z: this.pz,
          heading: this.heading,
        };
        this.playerVehicle = null;
      }
      // Step out to the driver's side door
      this.px += Math.cos(this.heading) * 2.6;
      this.pz -= Math.sin(this.heading) * 2.6;
      this.speed = 0;
      this.mode = 'foot';
      this.footRig.root.position.set(this.px, this.py, this.pz);
      this.footRig.root.rotation.set(0, this.heading, 0);
      this.scene.add(this.footRig.root);
      this.emitHud();
      return;
    }

    // On foot: Check if near a Police EU car -> Hijack (+2★!)
    for (let i = 0; i < this.police.length; i++) {
      const p = this.police[i];
      if (Math.hypot(p.x - this.px, p.z - this.pz) < 7.5) {
        this.scene.remove(this.footRig.root);
        this.scene.remove(p.visual.root);
        this.police.splice(i, 1);
        this.mode = 'police';
        this.playerVehicle = createVehicleVisual('police', this.textures);
        this.px = p.x;
        this.py = p.y;
        this.pz = p.z;
        this.heading = p.heading;
        this.playerVehicle.root.position.set(this.px, this.py, this.pz);
        this.scene.add(this.playerVehicle.root);
        this.addWantedHeat(42, '搶奪警車！通緝星級上升');
        this.emitHud();
        return;
      }
    }

    // On foot: Enter parked car!
    if (this.parkedCar && Math.hypot(this.parkedCar.x - this.px, this.parkedCar.z - this.pz) < 7.2) {
      this.scene.remove(this.footRig.root);
      this.mode = this.parkedCar.mode;
      this.playerVehicle = this.parkedCar.visual;
      this.px = this.parkedCar.x;
      this.py = this.parkedCar.y;
      this.pz = this.parkedCar.z;
      this.heading = this.parkedCar.heading;
      this.parkedCar = null;
      this.showBanner(`已上車：${this.playerVehicle.labelZh}`, 'WASD 駕駛 · Shift 氮氣 · Space 飄移', 'info', 2.4);
      this.emitHud();
      return;
    }

    // On foot: Hijack nearest AI Traffic car!
    let bestIdx = -1;
    let bestDist = 7.8;
    for (let i = 0; i < this.traffic.length; i++) {
      const t = this.traffic[i];
      const d = Math.hypot(t.x - this.px, t.z - this.pz);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    if (bestIdx >= 0) {
      const stolen = this.traffic[bestIdx];
      this.scene.remove(this.footRig.root);
      this.scene.remove(stolen.visual.root);
      this.mode = stolen.mode;
      this.playerVehicle = createVehicleVisual(stolen.mode, this.textures);
      this.px = stolen.x;
      this.py = stolen.y;
      this.pz = stolen.z;
      this.heading = stolen.heading;
      this.speed = stolen.speed * 0.35;
      this.playerVehicle.root.position.set(this.px, this.py, this.pz);
      this.scene.add(this.playerVehicle.root);

      // Respawn replaced traffic car further away
      stolen.visual = createVehicleVisual(stolen.mode, this.textures);
      stolen.x = this.px + (Math.random() > 0.5 ? 55 : -55);
      stolen.z = this.pz + (Math.random() > 0.5 ? 55 : -55);
      this.scene.add(stolen.visual.root);

      this.addWantedHeat(22, `GTA 搶車成功：${this.playerVehicle.labelZh}！`);
      this.emitHud();
    }
  }

  private addWantedHeat(amount: number, reason: string) {
    const prevStars = this.wantedStars;
    this.wantedHeat = Math.min(100, this.wantedHeat + amount);
    this.wantedStars = Math.min(5, Math.max(this.wantedStars, Math.ceil(this.wantedHeat / 20)));
    if (this.wantedStars > prevStars) {
      this.audio.playChime('wanted');
      this.showBanner(`通緝 ${'★'.repeat(this.wantedStars)}`, reason, 'wanted', 2.8);
    }
  }

  private clearWantedAndRepair(reason: string) {
    this.wantedStars = 0;
    this.wantedHeat = 0;
    this.bustedTimer = 0;
    this.hp = 100;
    this.armor = 100;
    this.nitro = 100;
    for (const p of this.police) this.scene.remove(p.visual.root);
    this.police = [];
    this.audio.playChime('complete');
    this.showBanner('洗底成功・星級清零', reason, 'mission', 3.0);
  }

  private triggerWastedOrBusted(kind: 'wasted' | 'busted') {
    this.freezeTimer = 3.2;
    this.speed = 0;
    this.bustedTimer = 0;
    const fine = Math.min(this.cash, 500);
    this.cash = Math.max(0, this.cash - fine);
    this.saveProgress();
    this.activeMission = null;
    this.beaconGroup.visible = false;
    this.audio.playChime('wanted');

    this.showBanner(
      kind === 'busted' ? 'BUSTED · 被捕拉咗' : 'WASTED · 重傷入院',
      kind === 'busted'
        ? `警署保釋金 HK$${fine.toLocaleString()} — 即將返中環出發`
        : `瑪麗醫院急症費 HK$${fine.toLocaleString()} — 即將返中環出發`,
      kind,
      3.2
    );

    window.setTimeout(() => {
      if (this.disposed) return;
      this.wantedStars = 0;
      this.wantedHeat = 0;
      this.hp = 100;
      this.armor = 100;
      this.nitro = 100;
      this.teleportToLocation('central');
    }, 2800);
  }

  private applyDamage(amount: number) {
    if (this.freezeTimer > 0) return;
    if (this.armor > 0) {
      const absorbed = Math.min(this.armor, amount);
      this.armor -= absorbed;
      amount -= absorbed;
    }
    if (amount > 0) this.hp = Math.max(0, this.hp - amount);
    if (this.hp <= 0) this.triggerWastedOrBusted('wasted');
  }

  private showBanner(
    text: string,
    subtext: string,
    tone: NonNullable<GameHudState['statusBanner']>['tone'],
    duration = 3.0
  ) {
    this.statusBanner = { text, subtext, tone };
    this.bannerTimer = duration;
  }

  // Event Handlers
  private handlePointerDown = (e: PointerEvent) => {
    this.audio.unlock();
    if (e.button !== 0) return;
    this.isDraggingCam = true;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  };

  private handlePointerMove = (e: PointerEvent) => {
    if (!this.isDraggingCam) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;

    this.camYawOffset -= dx * 0.0065;
    this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * 0.005, 0.06, 1.15);
  };

  private handlePointerUp = () => {
    this.isDraggingCam = false;
  };

  private handleWheel = (e: WheelEvent) => {
    this.camZoom = THREE.MathUtils.clamp(this.camZoom + e.deltaY * 0.0008, 0.55, 2.2);
  };

  private handleKeyDown = (e: KeyboardEvent) => {
    this.audio.unlock();
    const code = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
      e.preventDefault();
    }
    this.keys.add(code);
    if (e.repeat) return;

    if (code === 'KeyF') this.interactVehicle();
    else if (code === 'KeyC') this.cycleCameraMode();
    else if (code === 'KeyH' || code === 'KeyB') this.honkOrAction();
    else if (code === 'KeyE') {
      if (!this.activeMission) this.startMission('taxi');
      else this.honkOrAction();
    } else if (code === 'KeyV') {
      const order: PlayerMode[] = ['foot', 'taxi', 'supercar', 'bus', 'fly'];
      this.setPlayerMode(order[(order.indexOf(this.mode) + 1) % order.length]);
    }
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private handleResize = () => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.contextLost = true;
  };

  private handleContextRestored = () => {
    this.contextLost = false;
  };

  private updatePlayer(dt: number) {
    if (this.freezeTimer > 0) {
      this.freezeTimer = Math.max(0, this.freezeTimer - dt);
      return;
    }

    // Lock onto real LandsD 3D road elevation as soon as tiles stream under spawn point!
    if (!this.groundLocked) {
      const roadY = this.landsD.sampleSpawnRoadHeight(this.px, this.pz, this.approxGroundY);
      if (roadY !== null) {
        this.groundLocked = true;
        this.approxGroundY = roadY;
        if (this.mode !== 'fly') {
          this.py = roadY;
        }
        if (this.parkedCar) {
          const pyCar = this.landsD.sampleSpawnRoadHeight(this.parkedCar.x, this.parkedCar.z, roadY);
          this.parkedCar.y = pyCar ?? roadY;
          this.parkedCar.visual.root.position.y = this.parkedCar.y;
        }
        const rpY = this.landsD.sampleSpawnRoadHeight(this.resprayX, this.resprayZ, roadY);
        this.resprayY = rpY ?? roadY;
        this.resprayGroup.position.y = this.resprayY;
      }
    }

    const fwd = this.keys.has('KeyW') || this.keys.has('ArrowUp') || this.touchInput.forward;
    const back = this.keys.has('KeyS') || this.keys.has('ArrowDown') || this.touchInput.backward;
    const left = this.keys.has('KeyA') || this.keys.has('ArrowLeft') || this.touchInput.left;
    const right = this.keys.has('KeyD') || this.keys.has('ArrowRight') || this.touchInput.right;
    const space = this.keys.has('Space') || this.touchInput.handbrake;
    const shift = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchInput.boost;

    const inputThrottle = (fwd ? 1 : 0) - (back ? 1 : 0);
    const inputSteer = (left ? 1 : 0) - (right ? 1 : 0);

    // 1. FLYING eVTOL MODE over real 2026 Hong Kong LandsD 3D Mesh
    if (this.mode === 'fly' && this.playerVehicle) {
      this.heading += inputSteer * 2.1 * dt;
      const targetSpd = inputThrottle * (shift ? 95 : 52);
      this.speed = THREE.MathUtils.damp(this.speed, targetSpd, 4.5, dt);

      const vert = (space ? 1 : 0) - (this.keys.has('KeyQ') || this.keys.has('ControlLeft') ? 1 : 0);
      this.vy = THREE.MathUtils.damp(this.vy, vert * 34, 5.5, dt);

      const nx = this.px + Math.sin(this.heading) * this.speed * dt;
      const nz = this.pz + Math.cos(this.heading) * this.speed * dt;
      const groundHit = this.landsD.sampleGroundHeight(nx, nz, this.py, 50, 400);
      const minAlt = (groundHit ?? 0) + 3.5;

      this.px = nx;
      this.pz = nz;
      this.py = THREE.MathUtils.clamp(this.py + this.vy * dt, minAlt, 720);

      this.playerVehicle.root.position.set(this.px, this.py, this.pz);
      this.playerVehicle.root.rotation.set(
        THREE.MathUtils.clamp(this.speed * 0.004, -0.32, 0.32),
        this.heading,
        THREE.MathUtils.clamp(inputSteer * 0.25, -0.32, 0.32)
      );
      if (this.playerVehicle.rotors) {
        for (const r of this.playerVehicle.rotors) r.rotation.y += 28 * dt;
      }
      return;
    }

    // 2. GTA THIRD-PERSON ON-FOOT EXPLORATION on Real Hong Kong LandsD Streets!
    if (this.mode === 'foot') {
      // Camera-relative GTA movement when orbiting camera!
      let moveWorldX = 0;
      let moveWorldZ = 0;
      if (fwd || back || left || right) {
        const camForwardYaw = this.heading + this.camYawOffset;
        const localFwd = (fwd ? 1 : 0) - (back ? 1 : 0);
        const localStrafe = (right ? 1 : 0) - (left ? 1 : 0);
        moveWorldX = Math.sin(camForwardYaw) * localFwd - Math.cos(camForwardYaw) * localStrafe;
        moveWorldZ = Math.cos(camForwardYaw) * localFwd + Math.sin(camForwardYaw) * localStrafe;
        const mLen = Math.hypot(moveWorldX, moveWorldZ);
        if (mLen > 0.01) {
          moveWorldX /= mLen;
          moveWorldZ /= mLen;
          const desiredHeading = Math.atan2(moveWorldX, moveWorldZ);
          let diff = desiredHeading - this.heading;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          this.heading += THREE.MathUtils.clamp(diff, -10 * dt, 10 * dt);
        }
      }

      const isMoving = fwd || back || left || right;
      const targetSpd = isMoving ? (shift ? 7.8 : 3.6) : 0;
      this.speed = THREE.MathUtils.damp(this.speed, targetSpd, 10, dt);

      const nx = this.px + Math.sin(this.heading) * this.speed * dt;
      const nz = this.pz + Math.cos(this.heading) * this.speed * dt;

      // Forward building wall check against real LandsD photogrammetry mesh
      const wall = this.landsD.checkForwardWall(this.px, this.py, this.pz, Math.sin(this.heading), Math.cos(this.heading), 0.95);
      if (!wall.hit) {
        this.px = nx;
        this.pz = nz;
      } else {
        this.speed = 0;
      }

      // Ground raycast onto real LandsD pavement/road!
      const hitY = this.landsD.sampleGroundHeight(this.px, this.pz, this.py, 1.35, 18);
      const targetGroundY = hitY !== null ? hitY : this.approxGroundY;

      if (space && this.py <= targetGroundY + 0.15) {
        this.vy = 7.6;
      }
      this.vy -= 22 * dt;
      this.py += this.vy * dt;
      if (this.py <= targetGroundY) {
        this.py = targetGroundY;
        this.vy = 0;
      }

      const airborne = this.py > targetGroundY + 0.25;
      this.walkPhase += dt * (isMoving ? (shift ? 12.5 : 7.8) : 1.6);
      updateHumanoidAnimation(this.footRig, this.speed, shift && isMoving, airborne, false, dt, this.walkPhase);

      this.footRig.root.position.set(this.px, this.py, this.pz);
      this.footRig.root.rotation.set(0, this.heading, 0);
      return;
    }

    // 3. GTA DRIVING MODE on Official Hong Kong Lands Department Roads!
    if (!this.playerVehicle) return;

    const boosting = shift && this.nitro > 4 && fwd;
    this.nitro = boosting ? Math.max(0, this.nitro - 26 * dt) : Math.min(100, this.nitro + 10 * dt);

    const maxSpd = this.playerVehicle.maxSpeed * 0.65 * (boosting ? 1.45 : 1.0);
    const accel = this.playerVehicle.accel * 0.72 * (boosting ? 1.7 : 1.0);

    if (inputThrottle > 0) this.speed += accel * dt;
    else if (inputThrottle < 0) {
      if (this.speed > 2) this.speed -= accel * 2.0 * dt;
      else this.speed -= accel * 0.65 * dt;
    } else {
      this.speed = THREE.MathUtils.damp(this.speed, 0, 1.9, dt);
    }

    if (space) this.speed = THREE.MathUtils.damp(this.speed, 0, 2.3, dt);
    this.speed = THREE.MathUtils.clamp(this.speed, -16, maxSpd);

    const speedFactor = Math.min(1, Math.abs(this.speed) / 9);
    const driftBoost = space && Math.abs(this.speed) > 10 ? 1.45 : 1.0;
    const dirSign = this.speed >= -0.4 ? 1 : -1;
    this.heading += inputSteer * this.playerVehicle.turnRate * speedFactor * driftBoost * dirSign * dt;

    const targetLat = space ? -inputSteer * Math.abs(this.speed) * 0.24 : 0;
    this.lateralVel = THREE.MathUtils.damp(this.lateralVel, targetLat, 6.5, dt);

    const sinH = Math.sin(this.heading);
    const cosH = Math.cos(this.heading);
    const vx = sinH * this.speed + cosH * this.lateralVel;
    const vz = cosH * this.speed - sinH * this.lateralVel;
    const nx = this.px + vx * dt;
    const nz = this.pz + vz * dt;

    // Horizontal raycast collision against real Hong Kong buildings!
    const moveDirX = this.speed >= 0 ? sinH : -sinH;
    const moveDirZ = this.speed >= 0 ? cosH : -cosH;
    const wall = this.landsD.checkForwardWall(
      this.px,
      this.py,
      this.pz,
      moveDirX,
      moveDirZ,
      this.playerVehicle.radius + 0.65
    );

    if (wall.hit && Math.abs(this.speed) > 2) {
      if (this.collisionCooldown <= 0 && Math.abs(this.speed) > 9) {
        this.audio.playCollision(Math.abs(this.speed) / 40);
        this.applyDamage(Math.min(16, Math.abs(this.speed) * 0.35));
        this.collisionCooldown = 0.5;
      }
      this.px += wall.normalX * 0.45;
      this.pz += wall.normalZ * 0.45;
      this.speed *= -0.25;
    } else {
      this.px = nx;
      this.pz = nz;
    }

    // Raycast directly onto official Hong Kong Lands Department road/bridge surface!
    const roadY = this.landsD.sampleGroundHeight(this.px, this.pz, this.py, 2.2, 18);
    if (roadY !== null) {
      this.py = THREE.MathUtils.damp(this.py, roadY, 16, dt);
      this.approxGroundY = roadY;
    }

    // Speed trap wanted check (> 125 km/h on city roads!)
    const kmh = Math.abs(this.speed) * 3.6;
    if (kmh > 125 && this.speedTrapCooldown <= 0 && this.mode !== 'police') {
      this.addWantedHeat(16, '干諾道超速快相機影相！警車留意到你');
      this.speedTrapCooldown = 9;
    }

    // Visual wheel spin, steer, nitro & siren lightbars
    this.steerAngle = THREE.MathUtils.damp(this.steerAngle, inputSteer * 0.42, 12, dt);
    for (const piv of this.playerVehicle.frontWheelPivots) piv.rotation.y = this.steerAngle;
    for (const wh of this.playerVehicle.wheels) wh.rotation.x += this.speed * dt * 1.8;
    for (const fl of this.playerVehicle.nitroFlames) {
      fl.visible = boosting;
      if (boosting) fl.scale.set(1, 0.8 + Math.random() * 0.6, 1);
    }
    if (this.playerVehicle.sirenRed && this.playerVehicle.sirenBlue) {
      const flash = Math.floor(this.elapsed * 9) % 2 === 0;
      (this.playerVehicle.sirenRed.material as THREE.MeshStandardMaterial).emissiveIntensity = flash ? 3.2 : 0.2;
      (this.playerVehicle.sirenBlue.material as THREE.MeshStandardMaterial).emissiveIntensity = flash ? 0.2 : 3.2;
    }

    const roll = THREE.MathUtils.clamp(-inputSteer * speedFactor * (space ? 0.09 : 0.045), -0.12, 0.12);
    this.playerVehicle.root.position.set(this.px, this.py, this.pz);
    this.playerVehicle.root.rotation.set(0, this.heading, roll);

    // Night headlight aim
    if (this.headlight.intensity > 0) {
      this.headlight.position.set(this.px, this.py + 1.4, this.pz);
      this.headlight.target.position.set(this.px + sinH * 28, this.py + 0.2, this.pz + cosH * 28);
    }
  }

  private updatePedestrians(dt: number) {
    for (const ped of this.pedestrians) {
      ped.hitCooldown = Math.max(0, ped.hitCooldown - dt);
      ped.wanderTimer -= dt;
      if (ped.fleeTimer > 0) ped.fleeTimer -= dt;

      const dxP = ped.x - this.px;
      const dzP = ped.z - this.pz;
      const distP = Math.hypot(dxP, dzP);

      // Recycle faraway pedestrians smoothly around the player so HK streets always feel alive!
      if (distP > 92) {
        const ang = Math.random() * Math.PI * 2;
        const r = 24 + Math.random() * 44;
        ped.x = this.px + Math.cos(ang) * r;
        ped.z = this.pz + Math.sin(ang) * r;
        const hy = this.landsD.sampleGroundHeight(ped.x, ped.z, this.py, 4, 24);
        ped.y = hy ?? this.py;
        ped.fleeTimer = 0;
        continue;
      }

      // React to fast approaching car or police chase
      if (this.mode !== 'foot' && this.mode !== 'fly' && distP < 12 && Math.abs(this.speed) > 6) {
        ped.fleeTimer = 4.2;
        ped.heading = Math.atan2(dxP, dzP);
      }

      // Gentle random wandering turn
      if (ped.fleeTimer <= 0 && ped.wanderTimer <= 0) {
        ped.heading += (Math.random() - 0.5) * 1.4;
        ped.wanderTimer = 3 + Math.random() * 5;
      }

      const activeSpd = ped.fleeTimer > 0 ? 5.8 : ped.speed;
      const nx = ped.x + Math.sin(ped.heading) * activeSpd * dt;
      const nz = ped.z + Math.cos(ped.heading) * activeSpd * dt;

      // Turn away from real Hong Kong building walls
      const wall = this.landsD.checkForwardWall(ped.x, ped.y, ped.z, Math.sin(ped.heading), Math.cos(ped.heading), 1.4);
      if (wall.hit) {
        ped.heading += Math.PI * 0.72;
      } else {
        ped.x = nx;
        ped.z = nz;
      }

      // Sample real LandsD pavement elevation (throttled lightly via cheap local raycast)
      const gy = this.landsD.sampleGroundHeight(ped.x, ped.z, ped.y, 1.4, 14);
      if (gy !== null) ped.y = THREE.MathUtils.damp(ped.y, gy, 12, dt);

      ped.phase += dt * (ped.fleeTimer > 0 ? 13 : 6.2);
      updateHumanoidAnimation(ped.rig, activeSpd, ped.fleeTimer > 0, false, ped.fleeTimer > 0, dt, ped.phase);
      ped.rig.root.position.set(ped.x, ped.y, ped.z);
      ped.rig.root.rotation.y = ped.heading;

      // Player hits pedestrian while driving -> GTA Wanted Heat!
      if (this.mode !== 'foot' && this.mode !== 'fly' && distP < 2.3 && Math.abs(this.speed) > 4 && ped.hitCooldown <= 0) {
        ped.hitCooldown = 3.0;
        ped.fleeTimer = 6.0;
        ped.x += (dxP / (distP || 1)) * 3.5;
        ped.z += (dzP / (distP || 1)) * 3.5;
        this.audio.playCollision(0.55);
        this.addWantedHeat(22, '撞到路人！香港警方立即通緝');
      }
    }
  }

  private updateTraffic(dt: number) {
    for (const t of this.traffic) {
      const dx = this.px - t.x;
      const dz = this.pz - t.z;
      const dist = Math.hypot(dx, dz);

      // Recycle faraway traffic around player so HK roads stay bustling
      if (dist > 145) {
        const ang = Math.random() * Math.PI * 2;
        const r = 45 + Math.random() * 65;
        t.x = this.px + Math.cos(ang) * r;
        t.z = this.pz + Math.sin(ang) * r;
        const hy = this.landsD.sampleGroundHeight(t.x, t.z, this.py, 6, 30);
        t.y = hy ?? this.py;
        t.heading = this.heading + (Math.random() > 0.5 ? 0 : Math.PI);
        continue;
      }

      t.turnTimer -= dt;
      const sinH = Math.sin(t.heading);
      const cosH = Math.cos(t.heading);
      const wall = this.landsD.checkForwardWall(t.x, t.y, t.z, sinH, cosH, t.visual.radius + 3.2);
      if (wall.hit) {
        t.heading += Math.PI * 0.5;
      } else {
        t.x += sinH * t.speed * dt;
        t.z += cosH * t.speed * dt;
      }

      const gy = this.landsD.sampleGroundHeight(t.x, t.z, t.y, 2.2, 16);
      if (gy !== null) t.y = THREE.MathUtils.damp(t.y, gy, 12, dt);

      t.visual.root.position.set(t.x, t.y, t.z);
      t.visual.root.rotation.y = t.heading;
      for (const w of t.visual.wheels) w.rotation.x += t.speed * dt * 1.4;

      // Player vehicle collision with traffic
      if (this.mode !== 'fly' && Math.abs(this.py - t.y) < 3.5) {
        const pRad = this.mode === 'foot' ? 0.65 : (this.playerVehicle?.radius ?? 2.3);
        const minDist = pRad + t.visual.radius * 0.85;
        if (dist < minDist && dist > 0.001) {
          const push = minDist - dist;
          this.px += (dx / dist) * push;
          this.pz += (dz / dist) * push;
          if (this.mode !== 'foot' && this.collisionCooldown <= 0 && Math.abs(this.speed) > 7) {
            this.audio.playCollision(0.85);
            this.applyDamage(8);
            this.addWantedHeat(18, '撞車逃逸！警方展開追截');
            this.speed *= 0.45;
            this.collisionCooldown = 0.65;
          }
        }
      }
    }
  }

  private updatePoliceAndWanted(dt: number) {
    if (this.freezeTimer > 0) return;
    const desiredPolice = this.wantedStars > 0 ? Math.min(4, this.wantedStars) : 0;

    while (this.police.length < desiredPolice) {
      const ang = Math.random() * Math.PI * 2;
      const r = 48 + Math.random() * 35;
      const sx = this.px + Math.cos(ang) * r;
      const sz = this.pz + Math.sin(ang) * r;
      const sy = this.landsD.sampleGroundHeight(sx, sz, this.py, 8, 30) ?? this.py;
      const visual = createVehicleVisual('police', this.textures);
      visual.root.position.set(sx, sy, sz);
      this.scene.add(visual.root);
      this.police.push({
        id: `pol-${Date.now()}-${this.police.length}`,
        visual,
        x: sx,
        y: sy,
        z: sz,
        heading: Math.atan2(this.px - sx, this.pz - sz),
        speed: 18,
        ramCooldown: 0,
      });
    }

    let anyClose = false;
    let trapping = false;

    for (const p of this.police) {
      p.ramCooldown = Math.max(0, p.ramCooldown - dt);
      const dx = this.px - p.x;
      const dz = this.pz - p.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 95) anyClose = true;
      if (dist < 10 && Math.abs(this.speed) < 3.5 && this.mode !== 'fly') trapping = true;

      const desiredH = Math.atan2(dx, dz);
      let diff = desiredH - p.heading;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      p.heading += THREE.MathUtils.clamp(diff, -2.6 * dt, 2.6 * dt);

      const targetSpd = Math.min(24 + this.wantedStars * 4, Math.max(10, dist * 0.9));
      p.speed = THREE.MathUtils.damp(p.speed, targetSpd, 3.5, dt);

      const sinH = Math.sin(p.heading);
      const cosH = Math.cos(p.heading);
      const wall = this.landsD.checkForwardWall(p.x, p.y, p.z, sinH, cosH, p.visual.radius + 1.5);
      if (wall.hit) {
        p.heading += 0.95;
        p.speed *= 0.35;
      } else {
        p.x += sinH * p.speed * dt;
        p.z += cosH * p.speed * dt;
      }

      const gy = this.landsD.sampleGroundHeight(p.x, p.z, p.y, 2.5, 18);
      if (gy !== null) p.y = THREE.MathUtils.damp(p.y, gy, 12, dt);

      p.visual.root.position.set(p.x, p.y, p.z);
      p.visual.root.rotation.y = p.heading;
      for (const w of p.visual.wheels) w.rotation.x += p.speed * dt * 1.6;

      if (p.visual.sirenRed && p.visual.sirenBlue) {
        const flash = Math.floor(this.elapsed * 10 + p.x) % 2 === 0;
        (p.visual.sirenRed.material as THREE.MeshStandardMaterial).emissiveIntensity = flash ? 3.4 : 0.15;
        (p.visual.sirenBlue.material as THREE.MeshStandardMaterial).emissiveIntensity = flash ? 0.15 : 3.4;
      }

      const pRad = this.mode === 'foot' ? 0.7 : (this.playerVehicle?.radius ?? 2.3);
      if (this.mode !== 'fly' && Math.abs(this.py - p.y) < 3.5 && dist < pRad + p.visual.radius) {
        const push = pRad + p.visual.radius - dist;
        if (dist > 0.001) {
          this.px += (dx / dist) * push * 0.85;
          this.pz += (dz / dist) * push * 0.85;
        }
        if (p.ramCooldown <= 0) {
          this.audio.playCollision(1.0);
          this.applyDamage(8 + this.wantedStars * 2);
          p.ramCooldown = 1.2;
        }
      }
    }

    if (trapping && this.wantedStars > 0) {
      this.bustedTimer += dt;
      if (this.bustedTimer >= 3.2) {
        this.triggerWastedOrBusted('busted');
        return;
      }
    } else {
      this.bustedTimer = Math.max(0, this.bustedTimer - dt * 1.5);
    }

    if (this.wantedStars > 0 && (!anyClose || this.mode === 'fly')) {
      this.wantedHeat = Math.max(0, this.wantedHeat - dt * 4.0);
      if (this.wantedHeat <= 0) {
        this.clearWantedAndRepair('成功擺脫警方追捕！');
      } else {
        this.wantedStars = Math.max(1, Math.ceil(this.wantedHeat / 20));
      }
    }

    // Pay'n'Spray 車房洗底 auto-check
    this.resprayGroup.rotation.y = this.elapsed * 1.1;
    if (Math.hypot(this.px - this.resprayX, this.pz - this.resprayZ) < 10 && this.mode !== 'fly') {
      if (this.wantedStars > 0 || this.hp < 95 || this.armor < 95) {
        this.clearWantedAndRepair('車房洗底維修完成・星級清零');
      }
    }
  }

  private updateMission(dt: number) {
    if (!this.activeMission) {
      this.beaconGroup.visible = false;
      return;
    }

    const m = this.activeMission;
    m.timeLeft -= dt;
    if (m.type === 'taxi' && m.stage === 'dropoff') {
      m.fareMeter += Math.abs(this.speed) * dt * 0.25;
    }

    const localTarget = latLngToLocalMeters(m.targetLat, m.targetLng, this.anchorLat, this.anchorLng);
    const dist = Math.hypot(this.px - localTarget.x, this.pz - localTarget.z);
    m.distanceMeters = Math.round(dist);

    this.beaconGroup.visible = true;
    const by = this.landsD.sampleGroundHeight(localTarget.x, localTarget.z, this.py, 20, 60) ?? this.py;
    this.beaconGroup.position.set(localTarget.x, by, localTarget.z);
    this.beaconRing.rotation.z = this.elapsed * 2.2;
    const colHex = m.stage === 'pickup' ? 0x38bdf8 : 0xfacc15;
    (this.beaconBeam.material as THREE.MeshBasicMaterial).color.setHex(colHex);
    (this.beaconRing.material as THREE.MeshBasicMaterial).color.setHex(colHex);

    if (m.timeLeft <= 0) {
      this.showBanner('任務逾時失敗', '按 E 可重新接單', 'wanted', 3.0);
      this.activeMission = null;
      this.beaconGroup.visible = false;
      return;
    }

    if (dist < 18) {
      if (m.stage === 'pickup') {
        m.stage = 'dropoff';
        m.targetLat = m.dropoffLat;
        m.targetLng = m.dropoffLng;
        m.timeLeft = Math.max(m.timeLeft, m.maxTime * 0.88);
        this.audio.playChime('pickup');
        this.showBanner('乘客已上車・起錶 HK$29', `目的地：${m.dropoffNameZh}`, 'mission', 3.0);
      } else {
        const tip = Math.round(m.timeLeft * 15);
        const totalPay = Math.round(m.baseReward + m.fareMeter + tip);
        this.cash += totalPay;
        this.completedJobs += 1;
        this.saveProgress();
        this.audio.playChime('complete');
        this.showBanner(
          `任務完成！ +HK$${totalPay.toLocaleString()}`,
          `抵達 ${m.dropoffNameZh}（含貼士 HK$${tip}）`,
          'mission',
          3.8
        );
        this.activeMission = null;
        this.beaconGroup.visible = false;
      }
    }
  }

  private updateCamera(dt: number) {
    // Gently recenter yaw behind moving vehicle when user isn't manually dragging
    if (!this.isDraggingCam && this.mode !== 'foot' && Math.abs(this.speed) > 2.5) {
      this.camYawOffset = THREE.MathUtils.damp(this.camYawOffset, 0, 2.2, dt);
    }

    const totalYaw = this.heading + this.camYawOffset;
    const isFoot = this.mode === 'foot';
    const isBus = this.mode === 'bus';
    const isFly = this.mode === 'fly';

    if (this.cameraMode === 'top') {
      _camTarget.set(this.px, this.py + (isFly ? 140 : 85) * this.camZoom, this.pz + 18);
      _lookTarget.set(this.px, this.py + 1.2, this.pz);
    } else {
      let baseDist = isFoot ? 4.6 : isFly ? 15 : isBus ? 15 : 9.4;
      let lookUp = isFoot ? 1.55 : isBus ? 2.6 : 1.35;
      let shoulderRight = 0;

      if (this.cameraMode === 'shoulder') {
        baseDist = isFoot ? 2.9 : isBus ? 11 : 6.2;
        shoulderRight = isFoot ? 0.65 : 0;
      } else if (this.cameraMode === 'wide') {
        baseDist = isFoot ? 7.8 : isFly ? 22 : isBus ? 21 : 14.5;
      }

      const dist = baseDist * this.camZoom;
      const horizDist = dist * Math.cos(this.camPitch);
      const vertDist = dist * Math.sin(this.camPitch) + (isFoot ? 1.45 : isBus ? 3.2 : 1.6);

      const sinY = Math.sin(totalYaw);
      const cosY = Math.cos(totalYaw);
      // Right vector for GTA over-the-shoulder offset
      const rightX = -cosY * shoulderRight;
      const rightZ = sinY * shoulderRight;

      _camTarget.set(
        this.px - sinY * horizDist + rightX,
        this.py + vertDist,
        this.pz - cosY * horizDist + rightZ
      );
      _lookTarget.set(
        this.px + sinY * 6 + rightX,
        this.py + lookUp,
        this.pz + cosY * 6 + rightZ
      );
    }

    const dampK = this.isDraggingCam ? 18 : 9.0;
    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camTarget.x, dampK, dt);
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camTarget.y, dampK, dt);
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camTarget.z, dampK, dt);
    this.camera.lookAt(_lookTarget);

    // Subtle speed FOV punch when driving fast
    const targetFov = 58 + Math.min(16, Math.abs(this.speed) * 0.28);
    if (Math.abs(this.camera.fov - targetFov) > 0.08) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 5, dt);
      this.camera.updateProjectionMatrix();
    }

    // Keep shadow frustum & water plane centered on player
    this.keyLight.target.position.set(this.px, this.py, this.pz);
    this.keyLight.position.set(this.px + 120, this.py + 220, this.pz + 95);
    this.waterMesh.position.x = this.px;
    this.waterMesh.position.z = this.pz;

    if (this.weather === 'rain' && this.rainPoints.visible) {
      this.rainPoints.position.set(this.px, this.py - 5, this.pz);
      const arr = this.rainPoints.geometry.attributes.position.array as Float32Array;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i + 1] -= 44 * dt;
        if (arr[i + 1] < 0) arr[i + 1] = 55;
      }
      this.rainPoints.geometry.attributes.position.needsUpdate = true;
    }
  }

  private getNearVehiclePrompt(): string | null {
    if (this.mode !== 'foot') return null;
    for (const p of this.police) {
      if (Math.hypot(p.x - this.px, p.z - this.pz) < 7.5) return '按 F 搶奪香港警車 (+2★)';
    }
    if (this.parkedCar && Math.hypot(this.parkedCar.x - this.px, this.parkedCar.z - this.pz) < 7.2) {
      return `按 F 上車：${this.parkedCar.visual.labelZh}`;
    }
    for (const t of this.traffic) {
      if (Math.hypot(t.x - this.px, t.z - this.pz) < 7.8) {
        return `按 F 搶車：${t.visual.labelZh} (+1★)`;
      }
    }
    return null;
  }

  private emitHud() {
    const { lat, lng } = localMetersToLatLng(this.px, this.pz, this.anchorLat, this.anchorLng);
    const { districtZh, streetZh } = findNearestHKLocation(lat, lng);

    const blips: MinimapBlip[] = [];
    for (const p of this.police) {
      const ll = localMetersToLatLng(p.x, p.z, this.anchorLat, this.anchorLng);
      blips.push({ lat: ll.lat, lng: ll.lng, type: 'police' });
    }
    for (const t of this.traffic) {
      const ll = localMetersToLatLng(t.x, t.z, this.anchorLat, this.anchorLng);
      blips.push({ lat: ll.lat, lng: ll.lng, type: 'traffic' });
    }
    for (const ped of this.pedestrians) {
      const ll = localMetersToLatLng(ped.x, ped.z, this.anchorLat, this.anchorLng);
      blips.push({ lat: ll.lat, lng: ll.lng, type: 'pedestrian' });
    }
    if (this.parkedCar) {
      const ll = localMetersToLatLng(this.parkedCar.x, this.parkedCar.z, this.anchorLat, this.anchorLng);
      blips.push({ lat: ll.lat, lng: ll.lng, type: 'parked' });
    }
    const rpLL = localMetersToLatLng(this.resprayX, this.resprayZ, this.anchorLat, this.anchorLng);
    blips.push({ lat: rpLL.lat, lng: rpLL.lng, type: 'respray' });

    if (this.activeMission) {
      blips.push({ lat: this.activeMission.targetLat, lng: this.activeMission.targetLng, type: 'mission' });
    }

    this.onHudUpdate({
      mode: this.mode,
      weather: this.weather,
      cameraMode: this.cameraMode,
      speedKmh: Math.round(Math.abs(this.speed) * 3.6),
      altitude: Math.max(0, Math.round(this.py)),
      headingDeg: Math.round((((-this.heading * 180) / Math.PI) % 360 + 360) % 360),
      lat,
      lng,
      districtZh,
      streetZh,
      cash: Math.round(this.cash),
      hp: Math.round(this.hp),
      armor: Math.round(this.armor),
      nitro: Math.round(this.nitro),
      wantedStars: this.wantedStars,
      policeCount: this.police.length,
      pedestrianCount: this.pedestrians.length,
      activeMission: this.activeMission ? { ...this.activeMission } : null,
      completedJobs: this.completedJobs,
      nearVehiclePrompt: this.getNearVehiclePrompt(),
      nearResprayPrompt: Math.hypot(this.px - this.resprayX, this.pz - this.resprayZ) < 16,
      statusBanner: this.statusBanner,
      muted: this.audio.isMuted(),
      tilesLoaded: this.landsD.getLoadedTileCount(),
      groundLocked: this.groundLocked,
      customAvatarName: this.customAvatarName,
      blips,
    });
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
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
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
      this.lastTime = now;
      this.elapsed += dt;

      if (this.collisionCooldown > 0) this.collisionCooldown -= dt;
      if (this.speedTrapCooldown > 0) this.speedTrapCooldown -= dt;
      if (this.bannerTimer > 0) {
        this.bannerTimer -= dt;
        if (this.bannerTimer <= 0) this.statusBanner = null;
      }

      if (!this.contextLost) {
        this.updatePlayer(dt);
        this.updatePedestrians(dt);
        this.updateTraffic(dt);
        this.updatePoliceAndWanted(dt);
        this.updateMission(dt);
        this.updateCamera(dt);

        // Stream & refine Official 2026 Hong Kong Lands Department 3D Tiles around camera!
        this.landsD.update(this.camera, this.renderer);

        this.audio.updateContinuous(
          Math.abs(this.speed) * 3.6,
          this.mode === 'foot',
          this.mode === 'fly',
          this.wantedStars,
          this.elapsed
        );

        this.renderer.render(this.scene, this.camera);
      }

      this.hudEmitAccum += dt;
      if (this.hudEmitAccum >= 0.09) {
        this.hudEmitAccum = 0;
        this.emitHud();
      }

      if (this.isSoftwareGl) this.afterDraw(tick);
      else this.frameId = requestAnimationFrame(tick);
    };

    if (this.isSoftwareGl) this.frameId = window.setTimeout(tick, 16);
    else this.frameId = requestAnimationFrame(tick);
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    const dom = this.renderer.domElement;
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    dom.removeEventListener('wheel', this.handleWheel);
    dom.removeEventListener('webglcontextlost', this.handleContextLost);
    dom.removeEventListener('webglcontextrestored', this.handleContextRestored);
    this.landsD.dispose();
    this.audio.dispose();
    this.textures.dispose();
    this.renderer.dispose();
  }
}
