import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

function makeGltfLoader(): GLTFLoader {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  return loader;
}

export interface ArticulatedHumanoid {
  root: THREE.Group;
  hips: THREE.Group;
  spine: THREE.Group;
  head: THREE.Group;
  leftShoulder: THREE.Group;
  leftElbow: THREE.Group;
  rightShoulder: THREE.Group;
  rightElbow: THREE.Group;
  leftHip: THREE.Group;
  leftKnee: THREE.Group;
  rightHip: THREE.Group;
  rightKnee: THREE.Group;
  customMixer?: THREE.AnimationMixer;
  customActions?: {
    idle?: THREE.AnimationAction;
    walk?: THREE.AnimationAction;
    run?: THREE.AnimationAction;
    active?: THREE.AnimationAction;
  };
}

interface HumanoidPalette {
  jacket: number;
  shirt: number;
  pants: number;
  shoes: number;
  hair: number;
  skin: number;
  hasBackpack?: boolean;
  hasShades?: boolean;
}

const PROTAGONIST_PALETTE: HumanoidPalette = {
  jacket: 0x111827,
  shirt: 0xdc2626,
  pants: 0x1e293b,
  shoes: 0xf8fafc,
  hair: 0x0f172a,
  skin: 0xf0c29c,
  hasBackpack: true,
  hasShades: true,
};

const HK_PEDESTRIAN_PALETTES: HumanoidPalette[] = [
  // Central office worker (navy suit + white shirt)
  { jacket: 0x1e3a5f, shirt: 0xf8fafc, pants: 0x1e293b, shoes: 0x111827, hair: 0x111827, skin: 0xf2c6a0 },
  // Causeway Bay streetwear (olive hoodie + jeans)
  { jacket: 0x3f6212, shirt: 0xfef3c7, pants: 0x1d4ed8, shoes: 0xffffff, hair: 0x292524, skin: 0xeec09b, hasBackpack: true },
  // TST tourist / shopper (cream trench + charcoal)
  { jacket: 0xd6c7b2, shirt: 0x334155, pants: 0x334155, shoes: 0x78350f, hair: 0x3f2312, skin: 0xf5cfb0 },
  // Mong Kok sporty (crimson jacket + black joggers)
  { jacket: 0xb91c1c, shirt: 0xf8fafc, pants: 0x0f172a, shoes: 0xf59e0b, hair: 0x18181b, skin: 0xeab992, hasBackpack: true },
  // West Kowloon creative (slate denim + mustard)
  { jacket: 0x334155, shirt: 0xeab308, pants: 0x475569, shoes: 0xe2e8f0, hair: 0x1c1917, skin: 0xf1c4a0 },
  // Business smart casual (light blue shirt + khaki)
  { jacket: 0x38bdf8, shirt: 0xffffff, pants: 0xa8a29e, shoes: 0x451a03, hair: 0x0f172a, skin: 0xedc09a },
];

export function createArticulatedHumanoid(
  contactShadowTex: THREE.CanvasTexture,
  isProtagonist = false,
  variantIndex = 0
): ArticulatedHumanoid {
  const pal = isProtagonist
    ? PROTAGONIST_PALETTE
    : HK_PEDESTRIAN_PALETTES[variantIndex % HK_PEDESTRIAN_PALETTES.length];

  const root = new THREE.Group();

  const jacketMat = new THREE.MeshStandardMaterial({ color: pal.jacket, roughness: 0.62, metalness: 0.08 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: pal.shirt, roughness: 0.72 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: pal.pants, roughness: 0.78 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: pal.shoes, roughness: 0.48 });
  const skinMat = new THREE.MeshStandardMaterial({ color: pal.skin, roughness: 0.65 });
  const hairMat = new THREE.MeshStandardMaterial({ color: pal.hair, roughness: 0.75 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x090d14, roughness: 0.25, metalness: 0.8 });

  // Soft grounded contact shadow
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.1, 1.1),
    new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.52,
    })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  root.add(shadow);

  // Hips (pelvis pivot at 0.92m)
  const hips = new THREE.Group();
  hips.position.y = 0.92;
  root.add(hips);

  const pelvisMesh = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.24), pantsMat);
  hips.add(pelvisMesh);

  // Spine & Upper Torso
  const spine = new THREE.Group();
  spine.position.y = 0.08;
  hips.add(spine);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.52, 0.26), jacketMat);
  torso.position.y = 0.26;
  torso.castShadow = true;
  spine.add(torso);

  const frontTee = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.48, 0.275), shirtMat);
  frontTee.position.y = 0.26;
  spine.add(frontTee);

  if (pal.hasBackpack) {
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.38, 0.16), darkMat);
    pack.position.set(0, 0.28, -0.2);
    pack.castShadow = true;
    spine.add(pack);
  }

  // Neck + Head + Hair + Optional GTA Sunglasses
  const head = new THREE.Group();
  head.position.y = 0.54;
  spine.add(head);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.1, 8), skinMat);
  neck.position.y = 0.04;
  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.145, 14, 12), skinMat);
  cranium.position.y = 0.19;
  cranium.castShadow = true;
  const hairCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.154, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.58),
    hairMat
  );
  hairCap.position.y = 0.21;
  head.add(neck, cranium, hairCap);

  if (pal.hasShades) {
    const shades = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.055, 0.06), darkMat);
    shades.position.set(0, 0.2, 0.13);
    head.add(shades);
  }

  // 2-Segment Articulated Arms (Shoulder -> Upper Arm -> Elbow -> Forearm -> Hand)
  const buildArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.29, 0.48, 0);
    spine.add(shoulder);

    const upperArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.2, 4, 8), jacketMat);
    upperArm.position.y = -0.14;
    upperArm.castShadow = true;
    shoulder.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.y = -0.28;
    shoulder.add(elbow);

    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.18, 4, 8), jacketMat);
    forearm.position.y = -0.13;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), skinMat);
    hand.position.y = -0.27;
    elbow.add(forearm, hand);

    return { shoulder, elbow };
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // 2-Segment Articulated Legs (Hip -> Thigh -> Knee -> Shin -> Shoe)
  const buildLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.125, -0.04, 0);
    hips.add(hip);

    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.082, 0.28, 4, 8), pantsMat);
    thigh.position.y = -0.21;
    thigh.castShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.y = -0.43;
    hip.add(knee);

    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.28, 4, 8), pantsMat);
    shin.position.y = -0.21;
    shin.castShadow = true;
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.09, 0.25), shoeMat);
    shoe.position.set(0, -0.42, 0.05);
    knee.add(shin, shoe);

    return { hip, knee };
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  return {
    root,
    hips,
    spine,
    head,
    leftShoulder: leftArm.shoulder,
    leftElbow: leftArm.elbow,
    rightShoulder: rightArm.shoulder,
    rightElbow: rightArm.elbow,
    leftHip: leftLeg.hip,
    leftKnee: leftLeg.knee,
    rightHip: rightLeg.hip,
    rightKnee: rightLeg.knee,
  };
}

/**
 * Updates realistic multi-joint Mixamo-style locomotion (or plays loaded GLB AnimationMixer clips!).
 */
export function updateHumanoidAnimation(
  rig: ArticulatedHumanoid,
  speed: number,
  isSprinting: boolean,
  isAirborne: boolean,
  isFleeing: boolean,
  dt: number,
  phase: number
) {
  // If user imported a Mixamo / Blender .glb character, drive its AnimationMixer!
  if (rig.customMixer && rig.customActions) {
    rig.customMixer.update(dt);
    const { idle, walk, run } = rig.customActions;
    const absSpd = Math.abs(speed);
    const desired =
      absSpd > 5.5 && run
        ? run
        : absSpd > 0.5 && walk
          ? walk
          : idle || walk || run;
    if (desired && rig.customActions.active !== desired) {
      if (rig.customActions.active) {
        rig.customActions.active.fadeOut(0.2);
      }
      desired.reset().fadeIn(0.2).play();
      rig.customActions.active = desired;
    }
    return;
  }

  const absSpd = Math.abs(speed);
  const moving = absSpd > 0.35;

  if (isAirborne) {
    // GTA Jump Pose
    rig.hips.position.y = 0.94;
    rig.spine.rotation.x = 0.14;
    rig.leftHip.rotation.x = -0.65;
    rig.leftKnee.rotation.x = 0.85;
    rig.rightHip.rotation.x = 0.25;
    rig.rightKnee.rotation.x = 0.35;
    rig.leftShoulder.rotation.x = -1.2;
    rig.leftElbow.rotation.x = -0.5;
    rig.rightShoulder.rotation.x = -0.9;
    rig.rightElbow.rotation.x = -0.5;
    return;
  }

  if (!moving) {
    // Natural Idle Breathing + Subtle Head Scan
    const breathe = Math.sin(phase * 1.8);
    rig.hips.position.y = 0.92 + breathe * 0.012;
    rig.spine.rotation.set(0.02 + breathe * 0.015, 0, 0);
    rig.head.rotation.y = Math.sin(phase * 0.7) * 0.14;
    rig.leftHip.rotation.x = THREE.MathUtils.damp(rig.leftHip.rotation.x, 0, 10, dt);
    rig.rightHip.rotation.x = THREE.MathUtils.damp(rig.rightHip.rotation.x, 0, 10, dt);
    rig.leftKnee.rotation.x = THREE.MathUtils.damp(rig.leftKnee.rotation.x, 0.04, 10, dt);
    rig.rightKnee.rotation.x = THREE.MathUtils.damp(rig.rightKnee.rotation.x, 0.04, 10, dt);
    rig.leftShoulder.rotation.x = THREE.MathUtils.damp(rig.leftShoulder.rotation.x, 0.04, 10, dt);
    rig.rightShoulder.rotation.x = THREE.MathUtils.damp(rig.rightShoulder.rotation.x, -0.04, 10, dt);
    rig.leftElbow.rotation.x = THREE.MathUtils.damp(rig.leftElbow.rotation.x, -0.18, 10, dt);
    rig.rightElbow.rotation.x = THREE.MathUtils.damp(rig.rightElbow.rotation.x, -0.18, 10, dt);
    return;
  }

  // Smooth Stride Cycle (Walk / Sprint / Flee)
  const strideAmp = isSprinting || isFleeing ? 0.85 : 0.52;
  const armAmp = isSprinting || isFleeing ? 0.95 : 0.48;
  const s = Math.sin(phase);
  const c = Math.cos(phase);

  // Realistic vertical hip bob (two bounces per stride cycle)
  rig.hips.position.y = 0.91 + Math.abs(c) * (isSprinting ? 0.07 : 0.035);
  // Athletic forward lean & subtle torso counter-twist
  rig.spine.rotation.x = isSprinting || isFleeing ? 0.22 : 0.07;
  rig.spine.rotation.y = -s * (isSprinting ? 0.14 : 0.08);
  rig.head.rotation.y = s * 0.05;

  // Legs with realistic knee bend on swing-through
  rig.leftHip.rotation.x = s * strideAmp;
  rig.rightHip.rotation.x = -s * strideAmp;
  rig.leftKnee.rotation.x = Math.max(0.05, -c * (isSprinting ? 1.1 : 0.65) + 0.22);
  rig.rightKnee.rotation.x = Math.max(0.05, c * (isSprinting ? 1.1 : 0.65) + 0.22);

  // Arms counter-swinging (or raised slightly when fleeing in panic!)
  if (isFleeing) {
    rig.leftShoulder.rotation.x = -1.1 + Math.sin(phase * 1.4) * 0.4;
    rig.rightShoulder.rotation.x = -1.1 - Math.sin(phase * 1.4) * 0.4;
    rig.leftElbow.rotation.x = -1.1;
    rig.rightElbow.rotation.x = -1.1;
  } else {
    rig.leftShoulder.rotation.x = -s * armAmp;
    rig.rightShoulder.rotation.x = s * armAmp;
    rig.leftElbow.rotation.x = isSprinting ? -1.15 : -0.35 - Math.max(0, s) * 0.35;
    rig.rightElbow.rotation.x = isSprinting ? -1.15 : -0.35 - Math.max(0, -s) * 0.35;
  }
}

/**
 * Builds an articulated rig from a loaded GLB (Mixamo / Blender export).
 * Clip selection prefers exact idle/walk/run names so e.g. holding_walk
 * never replaces the plain walk cycle.
 */
function buildGlbRig(
  gltf: { scene: THREE.Group; animations: THREE.AnimationClip[] },
  contactShadowTex: THREE.CanvasTexture,
  targetHeight = 1.75
): ArticulatedHumanoid {
  const model = gltf.scene;

  // Auto-normalize bounding box to target height standing flush on y = 0
  const box = new THREE.Box3().setFromObject(model);
  const size = new THREE.Vector3();
  box.getSize(size);
  const height = size.y > 0.01 ? size.y : targetHeight;
  const scale = targetHeight / height;
  model.scale.setScalar(scale);

  const scaledBox = new THREE.Box3().setFromObject(model);
  model.position.y -= scaledBox.min.y;
  model.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
    // Default hairstyle only; customization UI switches Hair_* visibility.
    if (o.name.startsWith('Hair_') && o.name !== 'Hair_real_short') {
      o.visible = false;
    }
  });

  const root = new THREE.Group();
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.15, 1.15),
    new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.5,
    })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  root.add(shadow, model);

  const mixer = new THREE.AnimationMixer(model);
  const actions: NonNullable<ArticulatedHumanoid['customActions']> = {};
  const byName = new Map(gltf.animations.map((c) => [c.name.toLowerCase(), c]));
  const pick = (...names: string[]) => {
    for (const n of names) {
      const clip = byName.get(n);
      if (clip) return mixer.clipAction(clip);
    }
    return undefined;
  };
  actions.idle = pick('idle', 'fighting_idle', 'sitting_idle');
  actions.walk = pick('walk', 'walking', 'holding_walk');
  actions.run = pick('run', 'running', 'sprint');
  if (!actions.idle && gltf.animations[0]) {
    actions.idle = mixer.clipAction(gltf.animations[0]);
  }
  if (!actions.walk) actions.walk = actions.idle;
  if (actions.idle) {
    actions.idle.play();
    actions.active = actions.idle;
  }

  const dummy = new THREE.Group();
  return {
    root,
    hips: dummy,
    spine: dummy,
    head: dummy,
    leftShoulder: dummy,
    leftElbow: dummy,
    rightShoulder: dummy,
    rightElbow: dummy,
    leftHip: dummy,
    leftKnee: dummy,
    rightHip: dummy,
    rightKnee: dummy,
    customMixer: mixer,
    customActions: actions,
  };
}

/**
 * Loads ANY user-supplied Mixamo or Blender rigged .glb file as the GTA playable third-person avatar!
 */
export async function loadCustomGlbAvatar(
  file: File,
  contactShadowTex: THREE.CanvasTexture
): Promise<ArticulatedHumanoid> {
  const url = URL.createObjectURL(file);
  try {
    const gltf = await makeGltfLoader().loadAsync(url);
    return buildGlbRig(gltf, contactShadowTex);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Loads a bundled Mixamo / Blender .glb from the app's own public/models/
 * (player + pedestrian models shipped in this repo). See assets/README.md.
 */
export async function loadGlbAvatarFromUrl(
  url: string,
  contactShadowTex: THREE.CanvasTexture,
  targetHeight = 1.75
): Promise<ArticulatedHumanoid> {
  const gltf = await makeGltfLoader().loadAsync(url);
  return buildGlbRig(gltf, contactShadowTex, targetHeight);
}
