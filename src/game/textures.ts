import * as THREE from 'three';

export interface ProceduralTextures {
  facadeGlassDay: THREE.CanvasTexture;
  facadeGlassNight: THREE.CanvasTexture;
  facadeResidential: THREE.CanvasTexture;
  facadeResidentialNight: THREE.CanvasTexture;
  asphaltRoad: THREE.CanvasTexture;
  tramRoad: THREE.CanvasTexture;
  sidewalkTile: THREE.CanvasTexture;
  mplusLed: THREE.CanvasTexture;
  taxiSign: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = 1,
  isColor = true
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.anisotropy = Math.min(8, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextures {
  // 1. Modern Hong Kong Glass Curtain Wall (Day & Night Emissive)
  const [gDayC, gDay] = makeCanvas(512, 512);
  gDay.fillStyle = '#253549';
  gDay.fillRect(0, 0, 512, 512);

  const [gNightC, gNight] = makeCanvas(512, 512);
  gNight.fillStyle = '#03060c';
  gNight.fillRect(0, 0, 512, 512);

  const cols = 16;
  const rows = 32;
  const cw = 512 / cols;
  const rh = 512 / rows;

  for (let r = 0; r < rows; r++) {
    const floorLitBias = Math.sin(r * 0.7) > -0.2 ? 0.58 : 0.25;
    for (let c = 0; c < cols; c++) {
      const seed = Math.sin(r * 127.1 + c * 311.7) * 43758.5453;
      const rand = seed - Math.floor(seed);

      // Day glass tint
      const shade = 52 + Math.floor(rand * 36);
      gDay.fillStyle = `rgb(${shade}, ${shade + 22}, ${shade + 42})`;
      gDay.fillRect(c * cw + 2, r * rh + 2, cw - 4, rh - 4);

      // Subtle mullions
      gDay.fillStyle = '#182230';
      gDay.fillRect(c * cw, r * rh, cw, 2);

      // Night warm/cool office windows
      if (rand < floorLitBias) {
        const isWarm = rand > 0.28;
        gNight.fillStyle = isWarm
          ? `rgba(255, ${210 + Math.floor(rand * 35)}, 145, ${0.55 + rand * 0.45})`
          : `rgba(175, 225, 255, ${0.5 + rand * 0.45})`;
        gNight.fillRect(c * cw + 3, r * rh + 3, cw - 6, rh - 5);
      }
    }
  }

  // 2. Hong Kong Dense Residential / Commercial Tower Facade (Tong Lau / Estate style)
  const [resC, res] = makeCanvas(512, 512);
  res.fillStyle = '#c5bfb4';
  res.fillRect(0, 0, 512, 512);

  const [resNC, resN] = makeCanvas(512, 512);
  resN.fillStyle = '#04060a';
  resN.fillRect(0, 0, 512, 512);

  const rCols = 12;
  const rRows = 28;
  const rcw = 512 / rCols;
  const rrh = 512 / rRows;
  for (let r = 0; r < rRows; r++) {
    for (let c = 0; c < rCols; c++) {
      const seed = Math.sin(r * 93.7 + c * 217.3) * 19384.23;
      const rand = seed - Math.floor(seed);

      // Concrete band & AC box
      res.fillStyle = r % 2 === 0 ? '#b7b0a4' : '#cfc9be';
      res.fillRect(c * rcw, r * rrh, rcw, rrh);
      res.fillStyle = '#2d3748';
      res.fillRect(c * rcw + 6, r * rrh + 4, rcw - 12, rrh - 8);
      // Little white HK window AC unit
      if (rand > 0.35) {
        res.fillStyle = '#e2e8f0';
        res.fillRect(c * rcw + rcw - 13, r * rrh + rrh - 8, 7, 5);
      }

      if (rand < 0.42) {
        resN.fillStyle = rand < 0.16 ? '#fbbf24' : '#fef3c7';
        resN.fillRect(c * rcw + 7, r * rrh + 5, rcw - 14, rrh - 10);
      }
    }
  }

  // 3. Hong Kong Wet Asphalt Road (with HK dashed lane dividers & yellow double curb lines!)
  const [roadC, road] = makeCanvas(512, 512);
  road.fillStyle = '#232830';
  road.fillRect(0, 0, 512, 512);
  // Subtle aggregate noise
  for (let i = 0; i < 4500; i++) {
    const x = (Math.sin(i * 12.9898) * 43758.5453) % 1;
    const y = (Math.sin(i * 78.233) * 43758.5453) % 1;
    const v = 30 + (i % 18);
    road.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
    road.fillRect(Math.abs(x) * 512, Math.abs(y) * 512, 2, 2);
  }
  // HK double yellow no-stopping edge lines
  road.fillStyle = '#eab308';
  road.fillRect(14, 0, 6, 512);
  road.fillRect(25, 0, 6, 512);
  road.fillRect(481, 0, 6, 512);
  road.fillRect(492, 0, 6, 512);
  // Center white double divider
  road.fillStyle = '#f8fafc';
  road.fillRect(250, 0, 4, 512);
  road.fillRect(258, 0, 4, 512);
  // Dashed lane lines
  road.fillStyle = '#cbd5e1';
  for (let y = 0; y < 512; y += 64) {
    road.fillRect(136, y + 8, 5, 34);
    road.fillRect(371, y + 8, 5, 34);
  }
  // Cantonese road marking: 慢駛 SLOW
  road.save();
  road.fillStyle = 'rgba(248, 250, 252, 0.78)';
  road.font = 'bold 34px "Noto Sans TC", sans-serif';
  road.textAlign = 'center';
  road.fillText('慢 駛', 194, 240);
  road.fillText('SLOW', 318, 290);
  road.restore();

  // 4. HK Tramway Road (Hennessy / Des Voeux Road with steel tram rails!)
  const [tramC, tram] = makeCanvas(512, 512);
  tram.drawImage(roadC, 0, 0);
  tram.fillStyle = '#94a3b8';
  tram.fillRect(226, 0, 4, 512);
  tram.fillRect(244, 0, 4, 512);
  tram.fillRect(264, 0, 4, 512);
  tram.fillRect(282, 0, 4, 512);

  // 5. Sidewalk / Promenade concrete pavers
  const [swC, sw] = makeCanvas(256, 256);
  sw.fillStyle = '#646c78';
  sw.fillRect(0, 0, 256, 256);
  sw.strokeStyle = '#525a66';
  sw.lineWidth = 2;
  for (let x = 0; x <= 256; x += 32) {
    sw.beginPath();
    sw.moveTo(x, 0);
    sw.lineTo(x, 256);
    sw.stroke();
  }
  for (let y = 0; y <= 256; y += 32) {
    sw.beginPath();
    sw.moveTo(0, y);
    sw.lineTo(256, y);
    sw.stroke();
  }

  // 6. M+ Museum 2026 LED Media Facade Texture
  const [mpC, mp] = makeCanvas(512, 256);
  const mpGrad = mp.createLinearGradient(0, 0, 512, 256);
  mpGrad.addColorStop(0, '#0f172a');
  mpGrad.addColorStop(0.45, '#1e3a5f');
  mpGrad.addColorStop(1, '#0c4a6e');
  mp.fillStyle = mpGrad;
  mp.fillRect(0, 0, 512, 256);
  // Subtle LED horizontal scanlines
  mp.fillStyle = 'rgba(255,255,255,0.08)';
  for (let y = 0; y < 256; y += 6) {
    mp.fillRect(0, y, 512, 2);
  }
  mp.fillStyle = '#f8fafc';
  mp.font = '900 96px "Chakra Petch", sans-serif';
  mp.textAlign = 'center';
  mp.fillText('M+  2026', 256, 138);
  mp.fillStyle = '#38bdf8';
  mp.font = '700 28px "Noto Sans TC", sans-serif';
  mp.fillText('西九文化區  WEST KOWLOON', 256, 194);

  // 7. Hong Kong Red Taxi Roof Sign Texture
  const [txC, tx] = makeCanvas(256, 96);
  tx.fillStyle = '#ffffff';
  tx.fillRect(0, 0, 256, 96);
  tx.strokeStyle = '#dc2626';
  tx.lineWidth = 8;
  tx.strokeRect(4, 4, 248, 88);
  tx.fillStyle = '#b91c1c';
  tx.font = '900 38px "Noto Sans TC", sans-serif';
  tx.textAlign = 'center';
  tx.fillText('的士 TAXI', 128, 62);

  // 8. Soft radial contact shadow
  const [csC, cs] = makeCanvas(128, 128);
  const csGrad = cs.createRadialGradient(64, 64, 12, 64, 64, 62);
  csGrad.addColorStop(0, 'rgba(0,0,0,0.68)');
  csGrad.addColorStop(0.65, 'rgba(0,0,0,0.28)');
  csGrad.addColorStop(1, 'rgba(0,0,0,0)');
  cs.fillStyle = csGrad;
  cs.fillRect(0, 0, 128, 128);

  const facadeGlassDay = finalizeTexture(gDayC, maxAnisotropy, 1, 2, true);
  const facadeGlassNight = finalizeTexture(gNightC, maxAnisotropy, 1, 2, true);
  const facadeResidential = finalizeTexture(resC, maxAnisotropy, 1, 2, true);
  const facadeResidentialNight = finalizeTexture(resNC, maxAnisotropy, 1, 2, true);
  const asphaltRoad = finalizeTexture(roadC, maxAnisotropy, 1, 16, true);
  const tramRoad = finalizeTexture(tramC, maxAnisotropy, 1, 16, true);
  const sidewalkTile = finalizeTexture(swC, maxAnisotropy, 28, 28, true);
  const mplusLed = finalizeTexture(mpC, maxAnisotropy, 1, 1, true);
  const taxiSign = finalizeTexture(txC, maxAnisotropy, 1, 1, true);
  const contactShadow = finalizeTexture(csC, maxAnisotropy, 1, 1, true);

  return {
    facadeGlassDay,
    facadeGlassNight,
    facadeResidential,
    facadeResidentialNight,
    asphaltRoad,
    tramRoad,
    sidewalkTile,
    mplusLed,
    taxiSign,
    contactShadow,
    dispose() {
      facadeGlassDay.dispose();
      facadeGlassNight.dispose();
      facadeResidential.dispose();
      facadeResidentialNight.dispose();
      asphaltRoad.dispose();
      tramRoad.dispose();
      sidewalkTile.dispose();
      mplusLed.dispose();
      taxiSign.dispose();
      contactShadow.dispose();
    },
  };
}
