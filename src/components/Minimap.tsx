import { useEffect, useRef } from 'react';
import type { GameHudState } from '../game/types';

interface MinimapProps {
  hud: GameHudState;
}

const ZOOM = 16;
const TILE_SIZE = 256;
const tileCache = new Map<string, HTMLImageElement | 'loading' | 'error'>();

function latLngToTileFloat(lat: number, lng: number, z: number): { tx: number; ty: number } {
  const n = Math.pow(2, z);
  const tx = ((lng + 180) / 360) * n;
  const latRad = (lat * Math.PI) / 180;
  const ty = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;
  return { tx, ty };
}

function getLandsDTile(z: number, x: number, y: number): HTMLImageElement | null {
  const key = `${z}/${x}/${y}`;
  const cached = tileCache.get(key);
  if (cached instanceof HTMLImageElement) return cached;
  if (cached === 'loading' || cached === 'error') return null;

  tileCache.set(key, 'loading');
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.referrerPolicy = 'no-referrer';
  img.onload = () => {
    tileCache.set(key, img);
  };
  img.onerror = () => {
    tileCache.set(key, 'error');
  };
  // Official Hong Kong Lands Department free public 2D Street Basemap XYZ tile
  img.src = `https://mapapi.geodata.gov.hk/gs/api/v1.0.0/xyz/basemap/WGS84/${z}/${x}/${y}.png`;
  return null;
}

export function Minimap({ hud }: MinimapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const cx = w / 2;
    const cy = h / 2;

    ctx.fillStyle = '#0c1a2a';
    ctx.fillRect(0, 0, w, h);

    // Draw official Hong Kong Lands Department 2D road map tiles centered on player's real lat/lng!
    const centerTile = latLngToTileFloat(hud.lat, hud.lng, ZOOM);
    const baseTileX = Math.floor(centerTile.tx);
    const baseTileY = Math.floor(centerTile.ty);
    const offsetX = (centerTile.tx - baseTileX) * TILE_SIZE;
    const offsetY = (centerTile.ty - baseTileY) * TILE_SIZE;

    ctx.save();
    ctx.filter = 'brightness(0.62) contrast(1.18) saturate(0.75)';
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const img = getLandsDTile(ZOOM, baseTileX + dx, baseTileY + dy);
        if (img) {
          const drawX = cx - offsetX + dx * TILE_SIZE;
          const drawY = cy - offsetY + dy * TILE_SIZE;
          ctx.drawImage(img, drawX, drawY, TILE_SIZE, TILE_SIZE);
        }
      }
    }
    ctx.restore();

    const toRadar = (lat: number, lng: number) => {
      const pt = latLngToTileFloat(lat, lng, ZOOM);
      return {
        rx: cx + (pt.tx - centerTile.tx) * TILE_SIZE,
        ry: cy + (pt.ty - centerTile.ty) * TILE_SIZE,
      };
    };

    const flash = Math.floor(Date.now() / 180) % 2 === 0;
    for (const b of hud.blips) {
      const p = toRadar(b.lat, b.lng);
      if (b.type === 'pedestrian') {
        if (p.rx < 0 || p.rx > w || p.ry < 0 || p.ry > h) continue;
        ctx.fillStyle = 'rgba(241, 245, 249, 0.72)';
        ctx.beginPath();
        ctx.arc(p.rx, p.ry, 1.8, 0, Math.PI * 2);
        ctx.fill();
      } else if (b.type === 'traffic') {
        if (p.rx < 0 || p.rx > w || p.ry < 0 || p.ry > h) continue;
        ctx.fillStyle = 'rgba(248, 113, 113, 0.78)';
        ctx.fillRect(p.rx - 2, p.ry - 2, 4, 4);
      } else if (b.type === 'parked') {
        const rx = Math.max(8, Math.min(w - 8, p.rx));
        const ry = Math.max(8, Math.min(h - 8, p.ry));
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(rx, ry, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      } else if (b.type === 'respray') {
        const rx = Math.max(8, Math.min(w - 8, p.rx));
        const ry = Math.max(8, Math.min(h - 8, p.ry));
        ctx.fillStyle = '#10b981';
        ctx.beginPath();
        ctx.arc(rx, ry, 4.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (b.type === 'police') {
        const rx = Math.max(8, Math.min(w - 8, p.rx));
        const ry = Math.max(8, Math.min(h - 8, p.ry));
        ctx.fillStyle = flash ? '#ef4444' : '#3b82f6';
        ctx.beginPath();
        ctx.arc(rx, ry, 4.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (b.type === 'mission') {
        const rx = Math.max(10, Math.min(w - 10, p.rx));
        const ry = Math.max(10, Math.min(h - 10, p.ry));
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.arc(rx, ry, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#090d14';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }

    // Player heading arrow
    ctx.save();
    ctx.translate(cx, cy);
    const rad = ((180 - hud.headingDeg) * Math.PI) / 180;
    ctx.rotate(rad);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(-5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#090d14';
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('N', cx, 12);
  }, [hud]);

  return (
    <div className="relative w-[184px] h-[138px] rounded-lg overflow-hidden border border-white/15 bg-[#090d14]/90 shadow-lg">
      <canvas ref={canvasRef} width={184} height={138} className="block w-full h-full" />
      <div className="absolute bottom-1 left-2 right-2 flex items-center justify-between text-[10px] text-slate-200 font-mono-num pointer-events-none drop-shadow">
        <span>地政總署實景雷達</span>
        <span className="text-emerald-400">● 洗底</span>
      </div>
    </div>
  );
}
