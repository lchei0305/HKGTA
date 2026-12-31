import {
  Camera,
  Car,
  ChevronDown,
  ChevronUp,
  CloudRain,
  Compass,
  Flame,
  Footprints,
  MapPin,
  Moon,
  Navigation,
  Plane,
  ShieldAlert,
  Star,
  Sun,
  Sunset,
  Upload,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { HK_LOCATIONS, PROPERTY_MILESTONES } from '../game/hkGeography';
import type {
  CameraMode,
  GameHudState,
  MissionType,
  PlayerMode,
  TouchInputState,
  WeatherTimeMode,
} from '../game/types';
import { Minimap } from './Minimap';

interface GameHudProps {
  hud: GameHudState;
  onSetMode: (mode: PlayerMode) => void;
  onSetWeather: (weather: WeatherTimeMode) => void;
  onCycleCamera: () => void;
  onStartMission: (type: MissionType) => void;
  onCancelMission: () => void;
  onTeleport: (locationId: string) => void;
  onInteractVehicle: () => void;
  onTriggerChase: () => void;
  onToggleMute: () => void;
  onImportAvatar: (file: File) => void;
  onTouchInput: (partial: Partial<TouchInputState>) => void;
}

type DockTab = 'vehicles' | 'districts' | 'missions' | 'atmosphere';

export function GameHud({
  hud,
  onSetMode,
  onSetWeather,
  onCycleCamera,
  onStartMission,
  onCancelMission,
  onTeleport,
  onInteractVehicle,
  onTriggerChase,
  onToggleMute,
  onImportAvatar,
  onTouchInput,
}: GameHudProps) {
  const [dockOpen, setDockOpen] = useState(true);
  const [activeTab, setActiveTab] = useState<DockTab>('vehicles');
  const [showTouchPad, setShowTouchPad] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const nextMilestone =
    PROPERTY_MILESTONES.find((m) => hud.cash < m.target) ??
    PROPERTY_MILESTONES[PROPERTY_MILESTONES.length - 1];
  const milestonePct = Math.min(100, Math.round((hud.cash / nextMilestone.target) * 100));

  const camLabels: Record<CameraMode, string> = {
    thirdPerson: 'GTA 第三人稱',
    shoulder: '越肩近鏡',
    wide: '廣角追尾',
    top: '高空鳥瞰',
  };

  const holdBtn = (key: keyof TouchInputState) => ({
    onPointerDown: () => onTouchInput({ [key]: true }),
    onPointerUp: () => onTouchInput({ [key]: false }),
    onPointerLeave: () => onTouchInput({ [key]: false }),
    onPointerCancel: () => onTouchInput({ [key]: false }),
  });

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-3 sm:p-4">
      {/* Hidden Mixamo / Blender .glb Character File Input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".glb,.gltf"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onImportAvatar(f);
          e.target.value = '';
        }}
      />

      {/* TOP ROW */}
      <div className="flex items-start justify-between gap-4">
        {/* Top-Left: Real Hong Kong LandsD GPS Location Strip */}
        <div className="pointer-events-auto bg-[#090d14]/86 border border-white/12 rounded-lg px-3.5 py-2.5 shadow-lg max-w-[380px]">
          <div className="flex items-center justify-between gap-3">
            <h1 className="font-display text-sm sm:text-base font-bold tracking-wide text-white whitespace-nowrap">
              香港 2026：上車風雲 GTA
            </h1>
            <button
              type="button"
              onClick={onToggleMute}
              title={hud.muted ? '開啟音效' : '靜音'}
              className="p-1 rounded text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
            >
              {hud.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-200">
            <span className="font-medium text-amber-400">{hud.districtZh}</span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span className="truncate max-w-[190px]">{hud.streetZh}</span>
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-slate-400 font-mono-num">
            <span>
              {hud.lat.toFixed(5)}°N, {hud.lng.toFixed(5)}°E
            </span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span className="text-sky-400">
              地政總署 3D ({hud.tilesLoaded} 塊)
            </span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span className="inline-flex items-center gap-1 text-slate-300">
              <Users className="w-3 h-3" />
              {hud.pedestrianCount} 路人
            </span>
          </div>
        </div>

        {/* Top-Right: Classic GTA Wanted Stars + HK$ Cash + Health/Armor/Nitro */}
        <div className="pointer-events-auto flex flex-col items-end gap-2">
          <div className="bg-[#090d14]/86 border border-white/12 rounded-lg px-3.5 py-2.5 shadow-lg min-w-[222px]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1" aria-label={`通緝星級 ${hud.wantedStars} 星`}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <Star
                    key={n}
                    className={`w-4 h-4 transition-colors ${
                      n <= hud.wantedStars ? 'fill-amber-400 text-amber-400' : 'text-slate-600'
                    }`}
                  />
                ))}
              </div>
              <span className="text-[11px] text-slate-400 font-mono-num">
                {hud.wantedStars > 0 ? `警車 ${hud.policeCount} 部追截` : '治安良好'}
              </span>
            </div>

            <div className="mt-1.5 flex items-baseline justify-between gap-3">
              <span className="font-mono-num text-xl font-bold text-emerald-400 tracking-tight">
                HK${hud.cash.toLocaleString()}
              </span>
              <span className="text-[11px] text-slate-400 font-mono-num">
                完成 {hud.completedJobs} 單
              </span>
            </div>
            <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
              <span>{nextMilestone.nameZh}</span>
              <span className="font-mono-num text-slate-300">{milestonePct}%</span>
            </div>
            <div className="mt-1 h-1 w-full bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-400 transition-all duration-300"
                style={{ width: `${milestonePct}%` }}
              />
            </div>

            <div className="mt-2.5 grid grid-cols-3 gap-1.5">
              <div>
                <div className="flex justify-between text-[10px] text-slate-400 mb-0.5">
                  <span>血量</span>
                  <span className="font-mono-num">{hud.hp}</span>
                </div>
                <div className="h-1.5 bg-slate-800 rounded-sm overflow-hidden">
                  <div
                    className={`h-full transition-all ${hud.hp < 30 ? 'bg-red-500' : 'bg-emerald-500'}`}
                    style={{ width: `${hud.hp}%` }}
                  />
                </div>
              </div>
              <div>
                <div className="flex justify-between text-[10px] text-slate-400 mb-0.5">
                  <span>護甲</span>
                  <span className="font-mono-num">{hud.armor}</span>
                </div>
                <div className="h-1.5 bg-slate-800 rounded-sm overflow-hidden">
                  <div className="h-full bg-sky-400 transition-all" style={{ width: `${hud.armor}%` }} />
                </div>
              </div>
              <div>
                <div className="flex justify-between text-[10px] text-slate-400 mb-0.5">
                  <span>氮氣</span>
                  <span className="font-mono-num">{hud.nitro}</span>
                </div>
                <div className="h-1.5 bg-slate-800 rounded-sm overflow-hidden">
                  <div className="h-full bg-amber-400 transition-all" style={{ width: `${hud.nitro}%` }} />
                </div>
              </div>
            </div>
          </div>

          {hud.activeMission && (
            <div className="bg-[#090d14]/90 border border-amber-400/35 rounded-lg px-3.5 py-2.5 shadow-lg w-[252px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-amber-400">{hud.activeMission.titleZh}</span>
                <button
                  type="button"
                  onClick={onCancelMission}
                  className="text-slate-400 hover:text-white p-0.5"
                  title="取消任務"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <p className="mt-1 text-xs text-slate-100 leading-snug">
                {hud.activeMission.stage === 'pickup'
                  ? `前往接客：${hud.activeMission.pickupNameZh}`
                  : `送往目的：${hud.activeMission.dropoffNameZh}`}
              </p>
              <div className="mt-2 flex items-center justify-between text-xs font-mono-num border-t border-white/10 pt-1.5">
                <span className="text-sky-300">{hud.activeMission.distanceMeters} m</span>
                {hud.activeMission.type === 'taxi' && (
                  <span className="text-red-400 font-bold">
                    咪錶 HK${hud.activeMission.fareMeter.toFixed(1)}
                  </span>
                )}
                <span
                  className={`font-bold ${
                    hud.activeMission.timeLeft < 15 ? 'text-red-400' : 'text-amber-300'
                  }`}
                >
                  {Math.max(0, Math.ceil(hud.activeMission.timeLeft))}s
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* CENTER BANNERS & CONTEXT PROMPTS */}
      <div className="flex flex-col items-center justify-center pointer-events-none my-auto">
        {hud.statusBanner && (
          <div
            className={`animate-gta-banner px-6 py-3.5 rounded-lg border text-center shadow-2xl ${
              hud.statusBanner.tone === 'wasted'
                ? 'bg-[#1a0505]/92 border-red-500/60 text-red-400'
                : hud.statusBanner.tone === 'busted'
                  ? 'bg-[#071226]/92 border-sky-400/60 text-sky-300'
                  : hud.statusBanner.tone === 'wanted'
                    ? 'bg-[#1f0d05]/90 border-amber-500/50 text-amber-300'
                    : 'bg-[#090d14]/88 border-white/15 text-white'
            }`}
          >
            <div className="font-display text-xl sm:text-2xl font-bold tracking-wider">
              {hud.statusBanner.text}
            </div>
            <div className="mt-1 text-xs sm:text-sm text-slate-200 font-normal">
              {hud.statusBanner.subtext}
            </div>
          </div>
        )}

        {(hud.nearVehiclePrompt || hud.nearResprayPrompt) && (
          <button
            type="button"
            onClick={onInteractVehicle}
            className="pointer-events-auto mt-3 bg-[#090d14]/92 border border-amber-400/55 text-amber-300 hover:bg-amber-400/15 px-4 py-1.5 rounded-md text-xs font-medium shadow-lg transition-colors"
          >
            {hud.nearVehiclePrompt || '駛入綠色光圈即可免費洗底維修'}
          </button>
        )}
      </div>

      {/* BOTTOM ROW: Real LandsD Radar (Left) + Collapsible Dock (Center) + Speedometer (Right) */}
      <div className="flex items-end justify-between gap-3">
        <div className="pointer-events-auto hidden sm:block shrink-0">
          <Minimap hud={hud} />
        </div>

        {/* Unified Collapsible Bottom Control Dock */}
        <div className="pointer-events-auto flex flex-col items-center mx-auto max-w-[min(820px,96vw)]">
          <button
            type="button"
            onClick={() => setDockOpen((v) => !v)}
            className="flex items-center gap-1.5 px-3 py-1 rounded-t-md bg-[#090d14]/88 border border-b-0 border-white/12 text-[11px] text-slate-300 hover:text-white transition-colors"
          >
            {dockOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
            <span>{dockOpen ? '收起控制列' : '展開控制列'}</span>
          </button>

          {dockOpen && (
            <div className="w-full bg-[#090d14]/88 border border-white/12 rounded-lg p-2.5 shadow-2xl">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/10">
                <div className="flex items-center gap-1">
                  {(
                    [
                      ['vehicles', '人物 / 載具'],
                      ['districts', '全港 2026 傳送'],
                      ['missions', 'GTA 任務'],
                      ['atmosphere', '天氣 / Mixamo 模型'],
                    ] as [DockTab, string][]
                  ).map(([tabId, label]) => (
                    <button
                      key={tabId}
                      type="button"
                      onClick={() => setActiveTab(tabId)}
                      className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                        activeTab === tabId
                          ? 'bg-amber-500 text-slate-950 font-semibold'
                          : 'text-slate-300 hover:text-white hover:bg-white/10'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={onInteractVehicle}
                    className="px-2.5 py-1 text-xs font-medium rounded bg-white/10 hover:bg-white/15 text-slate-100 whitespace-nowrap shrink-0 transition-colors"
                  >
                    {hud.mode === 'foot' ? '上車 / 搶車 (F)' : '落車步行 (F)'}
                  </button>
                  <button
                    type="button"
                    onClick={onCycleCamera}
                    className="flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded bg-white/10 hover:bg-white/15 text-slate-100 whitespace-nowrap shrink-0 transition-colors"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>{camLabels[hud.cameraMode]}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowTouchPad((v) => !v)}
                    className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                      showTouchPad ? 'bg-sky-500 text-slate-950' : 'bg-white/10 hover:bg-white/15 text-slate-200'
                    }`}
                  >
                    觸控掣
                  </button>
                </div>
              </div>

              <div className="pt-2 flex flex-wrap items-center gap-1.5">
                {activeTab === 'vehicles' && (
                  <>
                    {(
                      [
                        ['foot', '第三人稱步行', Footprints],
                        ['taxi', '紅色的士', Car],
                        ['supercar', '電動超跑', Flame],
                        ['bus', '雙層巴士', Navigation],
                        ['police', 'EU 警車', ShieldAlert],
                        ['fly', '飛越全港', Plane],
                      ] as const
                    ).map(([m, label, Icon]) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => onSetMode(m)}
                        className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                          hud.mode === m
                            ? 'bg-red-600 text-white'
                            : 'bg-slate-800/90 text-slate-200 hover:bg-slate-700'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{label}</span>
                      </button>
                    ))}
                  </>
                )}

                {activeTab === 'districts' && (
                  <>
                    {HK_LOCATIONS.map((loc) => (
                      <button
                        key={loc.id}
                        type="button"
                        onClick={() => onTeleport(loc.id)}
                        className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded bg-slate-800/90 hover:bg-slate-700 text-slate-100 whitespace-nowrap shrink-0 transition-colors"
                      >
                        <MapPin className="w-3 h-3 text-amber-400" />
                        <span>{loc.nameZh}</span>
                      </button>
                    ))}
                  </>
                )}

                {activeTab === 'missions' && (
                  <>
                    <button
                      type="button"
                      onClick={() => onStartMission('taxi')}
                      className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded bg-red-600 hover:bg-red-500 text-white whitespace-nowrap shrink-0 transition-colors"
                    >
                      <Car className="w-3.5 h-3.5" />
                      <span>紅的載客單 (HK$29 起錶)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onStartMission('delivery')}
                      className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded bg-amber-500 hover:bg-amber-400 text-slate-950 whitespace-nowrap shrink-0 transition-colors"
                    >
                      <Flame className="w-3.5 h-3.5" />
                      <span>2026 極速跨區快遞</span>
                    </button>
                    <button
                      type="button"
                      onClick={onTriggerChase}
                      className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded bg-slate-800 hover:bg-slate-700 text-sky-300 whitespace-nowrap shrink-0 transition-colors"
                    >
                      <ShieldAlert className="w-3.5 h-3.5" />
                      <span>挑釁警方 (+1★ 追逐)</span>
                    </button>
                  </>
                )}

                {activeTab === 'atmosphere' && (
                  <>
                    {(
                      [
                        ['day', '真實日光', Sun],
                        ['sunset', '維港黃昏', Sunset],
                        ['night', '夜幕香港', Moon],
                        ['rain', '颱風微雨', CloudRain],
                      ] as const
                    ).map(([w, label, Icon]) => (
                      <button
                        key={w}
                        type="button"
                        onClick={() => onSetWeather(w)}
                        className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                          hud.weather === w
                            ? 'bg-sky-500 text-slate-950 font-semibold'
                            : 'bg-slate-800/90 text-slate-200 hover:bg-slate-700'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{label}</span>
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded bg-emerald-600 hover:bg-emerald-500 text-white whitespace-nowrap shrink-0 transition-colors"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>
                        {hud.customAvatarName
                          ? `已載入：${hud.customAvatarName}`
                          : '匯入 Mixamo / Blender 人物 (.glb)'}
                      </span>
                    </button>
                  </>
                )}
              </div>

              <div className="mt-2 pt-1.5 border-t border-white/8 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                <span>
                  滑鼠左鍵拖曳環視 · 滾輪縮放 · WASD 移動 · Shift 衝刺/氮氣 · Space 跳躍/飄移/上升 · F 上落/搶車 · H 響咹嚇路人
                </span>
                <span className="font-mono-num text-slate-300">
                  {hud.groundLocked ? '實景路面已對齊' : '串流地政總署 3D 路面中...'}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Bottom-Right Digital Speedometer & Altitude */}
        <div className="pointer-events-auto shrink-0 bg-[#090d14]/88 border border-white/12 rounded-lg px-3.5 py-2.5 shadow-lg text-right min-w-[116px]">
          <div className="font-mono-num text-3xl font-bold leading-none text-white">
            {hud.speedKmh}
          </div>
          <div className="mt-1 flex items-center justify-end gap-1.5 text-[11px] text-slate-400 font-mono-num">
            <span>KM/H</span>
            <span aria-hidden="true">·</span>
            <span className="flex items-center gap-0.5 text-sky-300">
              <Compass className="w-3 h-3" />
              {hud.headingDeg}°
            </span>
          </div>
          <div className="mt-0.5 text-[11px] font-mono-num text-amber-400">
            海拔 {hud.altitude}m
          </div>
        </div>
      </div>

      {/* Optional Touch Controls */}
      {showTouchPad && (
        <div className="pointer-events-none fixed inset-x-4 bottom-40 sm:bottom-36 flex items-end justify-between">
          <div className="pointer-events-auto flex items-center gap-2">
            <button
              type="button"
              {...holdBtn('left')}
              className="w-14 h-14 rounded-lg bg-[#090d14]/88 border border-white/20 text-white font-bold text-lg active:bg-amber-500 active:text-slate-950"
            >
              ◀
            </button>
            <button
              type="button"
              {...holdBtn('right')}
              className="w-14 h-14 rounded-lg bg-[#090d14]/88 border border-white/20 text-white font-bold text-lg active:bg-amber-500 active:text-slate-950"
            >
              ▶
            </button>
          </div>
          <div className="pointer-events-auto flex items-center gap-2">
            <button
              type="button"
              {...holdBtn('handbrake')}
              className="w-14 h-14 rounded-lg bg-[#090d14]/88 border border-white/20 text-amber-300 font-bold text-xs active:bg-amber-500 active:text-slate-950"
            >
              跳/飄
            </button>
            <button
              type="button"
              {...holdBtn('backward')}
              className="w-14 h-14 rounded-lg bg-[#090d14]/88 border border-white/20 text-red-300 font-bold text-xs active:bg-red-500 active:text-white"
            >
              後退
            </button>
            <button
              type="button"
              {...holdBtn('forward')}
              className="w-16 h-16 rounded-lg bg-emerald-600/90 border border-emerald-400/50 text-white font-bold text-sm active:bg-emerald-500"
            >
              前進
            </button>
            <button
              type="button"
              {...holdBtn('boost')}
              className="w-14 h-14 rounded-lg bg-sky-600/90 border border-sky-400/50 text-white font-bold text-xs active:bg-sky-500"
            >
              加速
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
