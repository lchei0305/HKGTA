import type { HKLocation } from './types';

const METERS_PER_DEG_LAT = 110740;
const METERS_PER_DEG_LNG = 102480; // cos(22.29°) * 111320

export const HK_LOCATIONS: HKLocation[] = [
  {
    id: 'central',
    nameZh: '中環 IFC・干諾道中',
    nameEn: 'Central IFC / Connaught Rd',
    districtZh: '中環 Central',
    streetZh: '干諾道中 Connaught Road Central',
    lat: 22.28465,
    lng: 114.15835,
    heading: Math.PI * 0.52,
    approxGroundY: 5.0,
  },
  {
    id: 'mongkok',
    nameZh: '旺角 彌敦道・朗豪坊',
    nameEn: 'Mong Kok Nathan Road',
    districtZh: '旺角 Mong Kok',
    streetZh: '彌敦道 / 亞皆老街',
    lat: 22.31865,
    lng: 114.16935,
    heading: 0,
    approxGroundY: 5.5,
  },
  {
    id: 'tst',
    nameZh: '尖沙咀 梳士巴利道・海旁',
    nameEn: 'Tsim Sha Tsui Waterfront',
    districtZh: '尖沙咀 Tsim Sha Tsui',
    streetZh: '梳士巴利道 Salisbury Road',
    lat: 22.29435,
    lng: 114.17045,
    heading: Math.PI * 0.5,
    approxGroundY: 4.5,
  },
  {
    id: 'westkowloon',
    nameZh: '西九文化區・M+ / ICC',
    nameEn: 'West Kowloon M+ & ICC',
    districtZh: '西九龍 West Kowloon',
    streetZh: '博物館道 Museum Drive',
    lat: 22.30125,
    lng: 114.1584,
    heading: Math.PI * 0.45,
    approxGroundY: 5.0,
  },
  {
    id: 'wanchai',
    nameZh: '灣仔 會議展覽中心',
    nameEn: 'Wan Chai HKCEC',
    districtZh: '灣仔 Wan Chai',
    streetZh: '博覽道東 Expo Drive East',
    lat: 22.28275,
    lng: 114.17315,
    heading: -Math.PI * 0.5,
    approxGroundY: 4.8,
  },
  {
    id: 'cwb',
    nameZh: '銅鑼灣 軒尼詩道・崇光',
    nameEn: 'Causeway Bay SOGO',
    districtZh: '銅鑼灣 Causeway Bay',
    streetZh: '軒尼詩道 Hennessy Road',
    lat: 22.28045,
    lng: 114.18445,
    heading: Math.PI * 0.5,
    approxGroundY: 5.0,
  },
  {
    id: 'kaitak',
    nameZh: '啟德體育園 (2026)',
    nameEn: 'Kai Tak Sports Park',
    districtZh: '啟德 Kai Tak',
    streetZh: '承啟道 Shing Kai Road',
    lat: 22.32285,
    lng: 114.19685,
    heading: Math.PI * 0.75,
    approxGroundY: 5.2,
  },
  {
    id: 'peak',
    nameZh: '太平山頂・凌霄閣',
    nameEn: 'Victoria Peak',
    districtZh: '太平山 The Peak',
    streetZh: '山頂道 Peak Road',
    lat: 22.27115,
    lng: 114.1499,
    heading: 0,
    approxGroundY: 396.0,
  },
  {
    id: 'hunghom',
    nameZh: '紅磡 海底隧道九龍口',
    nameEn: 'Cross-Harbour Tunnel',
    districtZh: '紅磡 Hung Hom',
    streetZh: '康莊道 Hong Chong Road',
    lat: 22.3015,
    lng: 114.18065,
    heading: Math.PI,
    approxGroundY: 6.0,
  },
  {
    id: 'airport',
    nameZh: '香港國際機場・赤鱲角',
    nameEn: 'HK International Airport',
    districtZh: '赤鱲角 Chek Lap Kok',
    streetZh: '暢航路 / 跑道南路',
    lat: 22.3152,
    lng: 113.9365,
    heading: -Math.PI * 0.5,
    approxGroundY: 6.5,
  },
];

export const PROPERTY_MILESTONES = [
  { nameZh: '深水埗上車儲蓄', target: 5000 },
  { nameZh: '屯門新盤按金', target: 25000 },
  { nameZh: '啟德兩房首期', target: 100000 },
  { nameZh: '中環半山豪宅', target: 500000 },
];

export function latLngToLocalMeters(
  lat: number,
  lng: number,
  anchorLat: number,
  anchorLng: number
): { x: number; z: number } {
  return {
    x: (lng - anchorLng) * METERS_PER_DEG_LNG,
    z: -(lat - anchorLat) * METERS_PER_DEG_LAT,
  };
}

export function localMetersToLatLng(
  x: number,
  z: number,
  anchorLat: number,
  anchorLng: number
): { lat: number; lng: number } {
  return {
    lat: anchorLat - z / METERS_PER_DEG_LAT,
    lng: anchorLng + x / METERS_PER_DEG_LNG,
  };
}

export function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const dx = (lng2 - lng1) * METERS_PER_DEG_LNG;
  const dz = (lat2 - lat1) * METERS_PER_DEG_LAT;
  return Math.hypot(dx, dz);
}

export function findNearestHKLocation(lat: number, lng: number): {
  districtZh: string;
  streetZh: string;
} {
  let best = HK_LOCATIONS[0];
  let bestDist = Infinity;
  for (const loc of HK_LOCATIONS) {
    const d = haversineMeters(lat, lng, loc.lat, loc.lng);
    if (d < bestDist) {
      bestDist = d;
      best = loc;
    }
  }
  if (bestDist < 420) {
    return { districtZh: best.districtZh, streetZh: best.streetZh };
  }
  if (bestDist < 1400) {
    return { districtZh: `${best.districtZh} 附近`, streetZh: '香港真實街道 (地政總署 3D)' };
  }
  if (lat > 22.286 && lat < 22.294 && lng > 114.15 && lng < 114.19) {
    return { districtZh: '維多利亞港 Victoria Harbour', streetZh: '維港水域上空' };
  }
  if (lat < 22.288) {
    return { districtZh: '香港島 Hong Kong Island', streetZh: '地政總署 2026 實景地圖' };
  }
  if (lng < 114.08) {
    return { districtZh: '大嶼山 / 赤鱲角 Lantau', streetZh: '地政總署 2026 實景地圖' };
  }
  return { districtZh: '九龍 / 新界 Kowloon & NT', streetZh: '地政總署 2026 實景地圖' };
}
