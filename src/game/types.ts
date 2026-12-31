export type PlayerMode = 'foot' | 'taxi' | 'supercar' | 'bus' | 'police' | 'fly';

export type WeatherTimeMode = 'day' | 'sunset' | 'night' | 'rain';

export type CameraMode = 'thirdPerson' | 'shoulder' | 'wide' | 'top';

export type MissionType = 'taxi' | 'delivery';

export interface HKLocation {
  id: string;
  nameZh: string;
  nameEn: string;
  districtZh: string;
  streetZh: string;
  lat: number;
  lng: number;
  heading: number;
  approxGroundY: number;
}

export interface ActiveMission {
  id: string;
  type: MissionType;
  titleZh: string;
  stage: 'pickup' | 'dropoff';
  pickupNameZh: string;
  dropoffNameZh: string;
  targetLat: number;
  targetLng: number;
  dropoffLat: number;
  dropoffLng: number;
  fareMeter: number;
  baseReward: number;
  timeLeft: number;
  maxTime: number;
  distanceMeters: number;
}

export interface MinimapBlip {
  lat: number;
  lng: number;
  type: 'police' | 'traffic' | 'pedestrian' | 'mission' | 'respray' | 'parked';
}

export interface GameHudState {
  mode: PlayerMode;
  weather: WeatherTimeMode;
  cameraMode: CameraMode;
  speedKmh: number;
  altitude: number;
  headingDeg: number;
  lat: number;
  lng: number;
  districtZh: string;
  streetZh: string;
  cash: number;
  hp: number;
  armor: number;
  nitro: number;
  wantedStars: number;
  policeCount: number;
  pedestrianCount: number;
  activeMission: ActiveMission | null;
  completedJobs: number;
  nearVehiclePrompt: string | null;
  nearResprayPrompt: boolean;
  statusBanner: {
    text: string;
    subtext: string;
    tone: 'wasted' | 'busted' | 'mission' | 'stunt' | 'wanted' | 'info';
  } | null;
  muted: boolean;
  tilesLoaded: number;
  groundLocked: boolean;
  customAvatarName: string | null;
  blips: MinimapBlip[];
}

export interface TouchInputState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  handbrake: boolean;
  boost: boolean;
}
