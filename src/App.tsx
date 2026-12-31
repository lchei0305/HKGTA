import { useCallback, useEffect, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import { HK2026GameEngine } from './game/gameEngine';
import { HK_LOCATIONS } from './game/hkGeography';
import type {
  GameHudState,
  MissionType,
  PlayerMode,
  TouchInputState,
  WeatherTimeMode,
} from './game/types';

const INITIAL_HUD: GameHudState = {
  mode: 'foot',
  weather: 'day',
  cameraMode: 'thirdPerson',
  speedKmh: 0,
  altitude: 5,
  headingDeg: 90,
  lat: HK_LOCATIONS[0].lat,
  lng: HK_LOCATIONS[0].lng,
  districtZh: HK_LOCATIONS[0].districtZh,
  streetZh: HK_LOCATIONS[0].streetZh,
  cash: 2800,
  hp: 100,
  armor: 100,
  nitro: 100,
  wantedStars: 0,
  policeCount: 0,
  pedestrianCount: 18,
  activeMission: null,
  completedJobs: 0,
  nearVehiclePrompt: null,
  nearResprayPrompt: false,
  statusBanner: null,
  muted: false,
  tilesLoaded: 0,
  groundLocked: false,
  customAvatarName: null,
  blips: [],
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<HK2026GameEngine | null>(null);
  const [hud, setHud] = useState<GameHudState>(INITIAL_HUD);
  const [webglError, setWebglError] = useState<string | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    try {
      const engine = new HK2026GameEngine(container, (nextState) => {
        setHud(nextState);
      });
      engineRef.current = engine;
      return () => {
        engine.dispose();
        engineRef.current = null;
      };
    } catch (err) {
      setWebglError(err instanceof Error ? err.message : 'WebGL 初始化失敗');
      return undefined;
    }
  }, []);

  const handleSetMode = useCallback((m: PlayerMode) => engineRef.current?.setPlayerMode(m), []);
  const handleSetWeather = useCallback((w: WeatherTimeMode) => engineRef.current?.setWeather(w), []);
  const handleCycleCamera = useCallback(() => engineRef.current?.cycleCameraMode(), []);
  const handleStartMission = useCallback((t: MissionType) => engineRef.current?.startMission(t), []);
  const handleCancelMission = useCallback(() => engineRef.current?.cancelMission(), []);
  const handleTeleport = useCallback((id: string) => engineRef.current?.teleportToLocation(id), []);
  const handleInteractVehicle = useCallback(() => engineRef.current?.interactVehicle(), []);
  const handleTriggerChase = useCallback(() => engineRef.current?.triggerWantedBoost(), []);
  const handleToggleMute = useCallback(() => engineRef.current?.toggleMute(), []);
  const handleImportAvatar = useCallback((file: File) => {
    void engineRef.current?.importCustomAvatar(file);
  }, []);
  const handleTouchInput = useCallback((p: Partial<TouchInputState>) => {
    engineRef.current?.setTouchInput(p);
  }, []);

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#090d14]">
      {/* Dedicated isolated WebGL canvas mount */}
      <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {webglError ? (
        <div className="absolute inset-0 flex items-center justify-center p-6 bg-[#090d14] text-slate-200">
          <div className="max-w-md border border-white/15 rounded-lg p-6 bg-slate-900/90 text-center">
            <h2 className="font-display text-lg font-bold text-white">3D 引擎未能啟動</h2>
            <p className="mt-2 text-sm text-slate-300">{webglError}</p>
          </div>
        </div>
      ) : (
        <GameHud
          hud={hud}
          onSetMode={handleSetMode}
          onSetWeather={handleSetWeather}
          onCycleCamera={handleCycleCamera}
          onStartMission={handleStartMission}
          onCancelMission={handleCancelMission}
          onTeleport={handleTeleport}
          onInteractVehicle={handleInteractVehicle}
          onTriggerChase={handleTriggerChase}
          onToggleMute={handleToggleMute}
          onImportAvatar={handleImportAvatar}
          onTouchInput={handleTouchInput}
        />
      )}
    </main>
  );
}
