import * as THREE from 'three';
import type { ProceduralTextures } from './textures';
import type { PlayerMode } from './types';

export interface VehicleVisual {
  root: THREE.Group;
  wheels: THREE.Object3D[];
  frontWheelPivots: THREE.Object3D[];
  nitroFlames: THREE.Mesh[];
  sirenRed?: THREE.Mesh;
  sirenBlue?: THREE.Mesh;
  rotors?: THREE.Object3D[];
  limbs?: {
    leftArm: THREE.Object3D;
    rightArm: THREE.Object3D;
    leftLeg: THREE.Object3D;
    rightLeg: THREE.Object3D;
  };
  radius: number;
  maxSpeed: number;
  accel: number;
  turnRate: number;
  labelZh: string;
}

function addContactShadow(parent: THREE.Group, tex: THREE.CanvasTexture, w: number, l: number) {
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(w, l),
    new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      opacity: 0.52,
    })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.04;
  parent.add(shadow);
}

function addWheelPair(
  parent: THREE.Group,
  z: number,
  halfTrack: number,
  radius: number,
  width: number,
  isFront: boolean,
  wheels: THREE.Object3D[],
  frontPivots: THREE.Object3D[]
) {
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.88, metalness: 0.08 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.25, metalness: 0.88 });

  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * halfTrack, radius, z);

    const spinGroup = new THREE.Group();
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 16), tireMat);
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;

    const rim = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.58, radius * 0.58, width + 0.04, 12),
      rimMat
    );
    rim.rotation.z = Math.PI / 2;

    spinGroup.add(tire, rim);
    pivot.add(spinGroup);
    parent.add(pivot);

    wheels.push(spinGroup);
    if (isFront) frontPivots.push(pivot);
  }
}

export function createVehicleVisual(
  mode: PlayerMode,
  textures: ProceduralTextures,
  customColor?: number
): VehicleVisual {
  const root = new THREE.Group();
  const wheels: THREE.Object3D[] = [];
  const frontWheelPivots: THREE.Object3D[] = [];
  const nitroFlames: THREE.Mesh[] = [];

  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.12,
    metalness: 0.88,
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xfef08a,
    emissiveIntensity: 1.6,
    roughness: 0.1,
  });
  const taillightMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xdc2626,
    emissiveIntensity: 1.4,
    roughness: 0.2,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.2,
    metalness: 0.92,
  });
  const nitroMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.85,
  });

  // 1. ICONIC HONG KONG RED TAXI (2026 市區紅的)
  if (mode === 'taxi') {
    const redBodyMat = new THREE.MeshPhysicalMaterial({
      color: customColor ?? 0xdc2626,
      roughness: 0.26,
      metalness: 0.35,
      clearcoat: 0.95,
      clearcoatRoughness: 0.12,
    });
    const silverTopMat = new THREE.MeshPhysicalMaterial({
      color: 0xe2e8f0,
      roughness: 0.28,
      metalness: 0.65,
      clearcoat: 0.8,
    });

    // Lower hull
    const lower = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.78, 4.7), redBodyMat);
    lower.position.y = 0.72;
    lower.castShadow = true;

    // Silver upper cabin (classic HK taxi two-tone!)
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.72, 2.55), silverTopMat);
    cabin.position.set(0, 1.42, -0.15);
    cabin.castShadow = true;

    // Windshield & side glass band
    const glassBand = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.56, 2.35), glassMat);
    glassBand.position.set(0, 1.38, -0.15);

    // Chrome front/rear bumpers & grille
    const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.24, 0.28), chromeMat);
    frontBumper.position.set(0, 0.44, 2.36);
    const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.24, 0.28), chromeMat);
    rearBumper.position.set(0, 0.44, -2.36);
    const grille = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.34, 0.12), chromeMat);
    grille.position.set(0, 0.74, 2.35);

    // Illuminated TAXI / 的士 roof box
    const signMat = new THREE.MeshStandardMaterial({
      map: textures.taxiSign,
      emissiveMap: textures.taxiSign,
      emissive: 0xffffff,
      emissiveIntensity: 0.9,
      roughness: 0.2,
    });
    const roofSign = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.32, 0.34), signMat);
    roofSign.position.set(0, 1.94, 0.15);

    // Headlights & Taillights
    for (const sx of [-0.72, 0.72]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.22, 0.12), headlightMat);
      hl.position.set(sx, 0.76, 2.36);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.22, 0.12), taillightMat);
      tl.position.set(sx, 0.78, -2.36);
      root.add(hl, tl);
    }

    // Nitro exhaust flame cone (hidden unless boosting)
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.24, 1.2, 8), nitroMat);
    flame.rotation.x = -Math.PI / 2;
    flame.position.set(0.45, 0.42, -2.95);
    flame.visible = false;
    nitroFlames.push(flame);

    root.add(lower, cabin, glassBand, frontBumper, rearBumper, grille, roofSign, flame);
    addWheelPair(root, 1.48, 1.02, 0.38, 0.28, true, wheels, frontWheelPivots);
    addWheelPair(root, -1.42, 1.02, 0.38, 0.28, false, wheels, frontWheelPivots);
    addContactShadow(root, textures.contactShadow, 2.7, 5.4);

    return {
      root,
      wheels,
      frontWheelPivots,
      nitroFlames,
      radius: 2.35,
      maxSpeed: 64,
      accel: 34,
      turnRate: 2.45,
      labelZh: '紅色的士 (市區 2026)',
    };
  }

  // 2. 2026 ELECTRIC SUPERCAR (中半山 GT 超跑)
  if (mode === 'supercar') {
    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: customColor ?? 0xf59e0b,
      roughness: 0.16,
      metalness: 0.65,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
    });
    const carbonMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.45,
      metalness: 0.6,
    });

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.24, 0.56, 4.95), bodyMat);
    chassis.position.y = 0.58;
    chassis.castShadow = true;

    const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.54, 2.2), glassMat);
    canopy.position.set(0, 1.08, -0.2);

    const hoodSlope = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.22, 1.65), bodyMat);
    hoodSlope.position.set(0, 0.88, 1.48);
    hoodSlope.rotation.x = 0.16;

    const splitter = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.14, 0.5), carbonMat);
    splitter.position.set(0, 0.3, 2.32);

    // Rear GT wing spoiler
    const wing = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.1, 0.48), carbonMat);
    wing.position.set(0, 1.24, -2.28);
    for (const sx of [-0.65, 0.65]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.45, 0.28), carbonMat);
      strut.position.set(sx, 1.0, -2.26);
      root.add(strut);
    }

    // Sleek full-width LED lightbars
    const frontBar = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.12, 0.12), headlightMat);
    frontBar.position.set(0, 0.64, 2.48);
    const rearBar = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.14, 0.12), taillightMat);
    rearBar.position.set(0, 0.72, -2.48);

    // Twin nitro cones
    for (const sx of [-0.52, 0.52]) {
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.22, 1.55, 8), nitroMat);
      flame.rotation.x = -Math.PI / 2;
      flame.position.set(sx, 0.44, -3.15);
      flame.visible = false;
      nitroFlames.push(flame);
      root.add(flame);
    }

    root.add(chassis, canopy, hoodSlope, splitter, wing, frontBar, rearBar);
    addWheelPair(root, 1.52, 1.12, 0.38, 0.34, true, wheels, frontWheelPivots);
    addWheelPair(root, -1.52, 1.12, 0.4, 0.38, false, wheels, frontWheelPivots);
    addContactShadow(root, textures.contactShadow, 2.9, 5.7);

    return {
      root,
      wheels,
      frontWheelPivots,
      nitroFlames,
      radius: 2.45,
      maxSpeed: 94,
      accel: 52,
      turnRate: 2.7,
      labelZh: '中環 GT-26 電動超跑',
    };
  }

  // 3. HONG KONG DOUBLE-DECKER BUS (九巴 / 城巴雙層巴士)
  if (mode === 'bus') {
    const busRedMat = new THREE.MeshPhysicalMaterial({
      color: customColor ?? 0xb91c1c,
      roughness: 0.32,
      metalness: 0.28,
      clearcoat: 0.75,
    });
    const creamMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.45 });
    const routeLedMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.5,
    });

    const lowerDeck = new THREE.Mesh(new THREE.BoxGeometry(2.55, 1.8, 9.4), busRedMat);
    lowerDeck.position.y = 1.45;
    lowerDeck.castShadow = true;

    const upperDeck = new THREE.Mesh(new THREE.BoxGeometry(2.52, 1.75, 9.3), creamMat);
    upperDeck.position.y = 3.22;
    upperDeck.castShadow = true;

    const roofCap = new THREE.Mesh(new THREE.BoxGeometry(2.56, 0.28, 9.4), busRedMat);
    roofCap.position.y = 4.22;

    const acPod = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.42, 4.4), chromeMat);
    acPod.position.set(0, 4.5, -0.5);

    const upperGlass = new THREE.Mesh(new THREE.BoxGeometry(2.58, 0.95, 8.6), glassMat);
    upperGlass.position.y = 3.35;

    const lowerGlass = new THREE.Mesh(new THREE.BoxGeometry(2.58, 0.9, 8.2), glassMat);
    lowerGlass.position.y = 1.65;

    const routeBoard = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.36, 0.12), routeLedMat);
    routeBoard.position.set(0, 2.55, 4.72);

    for (const sx of [-0.9, 0.9]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.26, 0.12), headlightMat);
      hl.position.set(sx, 0.9, 4.72);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.34, 0.12), taillightMat);
      tl.position.set(sx, 1.1, -4.72);
      root.add(hl, tl);
    }

    root.add(lowerDeck, upperDeck, roofCap, acPod, upperGlass, lowerGlass, routeBoard);
    addWheelPair(root, 3.0, 1.24, 0.52, 0.36, true, wheels, frontWheelPivots);
    addWheelPair(root, -2.1, 1.24, 0.52, 0.36, false, wheels, frontWheelPivots);
    addWheelPair(root, -3.4, 1.24, 0.52, 0.36, false, wheels, frontWheelPivots);
    addContactShadow(root, textures.contactShadow, 3.2, 10.4);

    return {
      root,
      wheels,
      frontWheelPivots,
      nitroFlames,
      radius: 4.4,
      maxSpeed: 46,
      accel: 19,
      turnRate: 1.65,
      labelZh: '968 過海雙層巴士',
    };
  }

  // 4. HONG KONG POLICE INTERCEPTOR / EU 衝鋒車
  if (mode === 'police') {
    const whiteMat = new THREE.MeshPhysicalMaterial({
      color: 0xf8fafc,
      roughness: 0.24,
      metalness: 0.25,
      clearcoat: 0.9,
    });
    const stripeBlueMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.35 });
    const stripeRedMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35 });

    const body = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.92, 4.95), whiteMat);
    body.position.y = 0.8;
    body.castShadow = true;

    const stripeB = new THREE.Mesh(new THREE.BoxGeometry(2.16, 0.22, 4.7), stripeBlueMat);
    stripeB.position.y = 0.72;
    const stripeR = new THREE.Mesh(new THREE.BoxGeometry(2.16, 0.14, 4.7), stripeRedMat);
    stripeR.position.y = 0.9;

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.78, 2.75), whiteMat);
    cabin.position.set(0, 1.56, -0.1);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.58, 2.52), glassMat);
    glass.position.set(0, 1.52, -0.1);

    const pushBar = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.45, 0.24), glassMat);
    pushBar.position.set(0, 0.65, 2.56);

    // Flashing Red & Blue Lightbar
    const sirenRedMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xef4444,
      emissiveIntensity: 2.2,
    });
    const sirenBlueMat = new THREE.MeshStandardMaterial({
      color: 0x3b82f6,
      emissive: 0x2563eb,
      emissiveIntensity: 2.2,
    });
    const barMount = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.12, 0.34), glassMat);
    barMount.position.set(0, 2.0, 0.1);
    const sirenRed = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.22, 0.3), sirenRedMat);
    sirenRed.position.set(-0.36, 2.12, 0.1);
    const sirenBlue = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.22, 0.3), sirenBlueMat);
    sirenBlue.position.set(0.36, 2.12, 0.1);

    for (const sx of [-0.74, 0.74]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.22, 0.12), headlightMat);
      hl.position.set(sx, 0.8, 2.48);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.22, 0.12), taillightMat);
      tl.position.set(sx, 0.82, -2.48);
      root.add(hl, tl);
    }

    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.24, 1.3, 8), nitroMat);
    flame.rotation.x = -Math.PI / 2;
    flame.position.set(0, 0.44, -3.05);
    flame.visible = false;
    nitroFlames.push(flame);

    root.add(body, stripeB, stripeR, cabin, glass, pushBar, barMount, sirenRed, sirenBlue, flame);
    addWheelPair(root, 1.56, 1.06, 0.4, 0.3, true, wheels, frontWheelPivots);
    addWheelPair(root, -1.5, 1.06, 0.4, 0.3, false, wheels, frontWheelPivots);
    addContactShadow(root, textures.contactShadow, 2.8, 5.7);

    return {
      root,
      wheels,
      frontWheelPivots,
      nitroFlames,
      sirenRed,
      sirenBlue,
      radius: 2.45,
      maxSpeed: 82,
      accel: 46,
      turnRate: 2.6,
      labelZh: '香港警察 EU 衝鋒車',
    };
  }

  // 5. FLYING PERSONAL AIR-TAXI / DRONE RIG (2026 維港低空飛行器)
  if (mode === 'fly') {
    const podMat = new THREE.MeshPhysicalMaterial({
      color: 0xe2e8f0,
      roughness: 0.2,
      metalness: 0.72,
      clearcoat: 1.0,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: 0x0ea5e9,
      emissive: 0x0284c7,
      emissiveIntensity: 1.1,
      roughness: 0.2,
    });

    const hull = new THREE.Mesh(new THREE.CapsuleGeometry(0.85, 1.4, 8, 16), podMat);
    hull.rotation.x = Math.PI / 2;
    hull.position.y = 1.25;
    hull.castShadow = true;

    const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.82, 16, 12), glassMat);
    canopy.scale.set(0.95, 0.75, 1.35);
    canopy.position.set(0, 1.52, 0.35);

    const rotors: THREE.Object3D[] = [];
    const armOffsets = [
      [-1.55, 1.55],
      [1.55, 1.55],
      [-1.55, -1.55],
      [1.55, -1.55],
    ];
    for (const [ax, az] of armOffsets) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 2.2), chromeMat);
      arm.position.set(ax * 0.5, 1.3, az * 0.5);
      arm.rotation.y = Math.atan2(ax, az);
      root.add(arm);

      const duct = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.08, 8, 20), accentMat);
      duct.rotation.x = Math.PI / 2;
      duct.position.set(ax, 1.45, az);
      root.add(duct);

      const rotor = new THREE.Group();
      rotor.position.set(ax, 1.48, az);
      const blade1 = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.03, 0.14), chromeMat);
      const blade2 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.03, 1.22), chromeMat);
      rotor.add(blade1, blade2);
      root.add(rotor);
      rotors.push(rotor);
    }

    root.add(hull, canopy);
    addContactShadow(root, textures.contactShadow, 3.4, 3.4);

    return {
      root,
      wheels,
      frontWheelPivots,
      nitroFlames,
      rotors,
      radius: 2.2,
      maxSpeed: 105,
      accel: 60,
      turnRate: 2.8,
      labelZh: '維港低空飛行器 (eVTOL)',
    };
  }

  // 6. ON-FOOT ARTICULATED HONG KONG STREET EXPLORER (步行模式)
  const jacketMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.65 });
  const teeMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.7 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.8 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf1c27d, roughness: 0.65 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 });

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.82, 0.36), jacketMat);
  torso.position.y = 1.25;
  torso.castShadow = true;

  const shirtStripe = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.78, 0.38), teeMat);
  shirtStripe.position.y = 1.25;

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 12), skinMat);
  head.position.y = 1.88;
  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.25, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
    jacketMat
  );
  hair.position.y = 1.91;

  const makeLimb = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, addShoe = false) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, 0);
    const seg = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    seg.position.y = -h / 2;
    seg.castShadow = true;
    pivot.add(seg);
    if (addShoe) {
      const shoe = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.14, d + 0.14), shoeMat);
      shoe.position.set(0, -h + 0.07, 0.05);
      pivot.add(shoe);
    }
    root.add(pivot);
    return pivot;
  };

  const leftArm = makeLimb(0.2, 0.72, 0.22, jacketMat, -0.45, 1.6);
  const rightArm = makeLimb(0.2, 0.72, 0.22, jacketMat, 0.45, 1.6);
  const leftLeg = makeLimb(0.24, 0.84, 0.26, pantsMat, -0.18, 0.84, true);
  const rightLeg = makeLimb(0.24, 0.84, 0.26, pantsMat, 0.18, 0.84, true);

  root.add(torso, shirtStripe, head, hair);
  addContactShadow(root, textures.contactShadow, 1.1, 1.1);

  return {
    root,
    wheels,
    frontWheelPivots,
    nitroFlames,
    limbs: { leftArm, rightArm, leftLeg, rightLeg },
    radius: 0.7,
    maxSpeed: 16,
    accel: 32,
    turnRate: 4.0,
    labelZh: '步行探索',
  };
}
