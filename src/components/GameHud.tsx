import { useEffect, useRef } from 'react';
import { Flag, Pause, RotateCcw, Settings, Volume2, VolumeX } from 'lucide-react';
import type { HudSnapshot } from '../game/types';

interface GameHudProps {
  hud: HudSnapshot;
  bannerHeightPx?: number;
  onToggleSettings: () => void;
  onCloseSettings: () => void;
  onCheckpoint: () => void;
  onToggleMute: () => void;
  onRestart: () => void;
  onPause: () => void;
}

function formatTimer(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function GameHud({
  hud,
  bannerHeightPx = 0,
  onToggleSettings,
  onCloseSettings,
  onCheckpoint,
  onToggleMute,
  onRestart,
  onPause,
}: GameHudProps) {
  const settingsRef = useRef<HTMLDivElement | null>(null);
  const isSettingsOpen = Boolean(hud.menuPaused) && hud.phase === 'playing';

  useEffect(() => {
    if (!isSettingsOpen) return;

    const handlePointerDownOutside = (e: PointerEvent) => {
      if (settingsRef.current && !settingsRef.current.contains(e.target as Node)) {
        onCloseSettings();
      }
    };

    window.addEventListener('pointerdown', handlePointerDownOutside);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDownOutside);
    };
  }, [isSettingsOpen, onCloseSettings]);

  return (
    <div
      className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-3.5 sm:p-5 pt-[max(0.875rem,env(safe-area-inset-top))] pl-[max(0.875rem,env(safe-area-inset-left))] pr-[max(0.875rem,env(safe-area-inset-right))]"
      style={
        bannerHeightPx > 0
          ? { paddingBottom: `calc(max(0.875rem, env(safe-area-inset-bottom)) + ${bannerHeightPx}px)` }
          : undefined
      }
    >
      {/* Top Perimeter Clusters */}
      <div className="flex items-start justify-between gap-3">
        {/* Top-left Altitude & Progress Plaque */}
        <div
          className="hud-plaque flex min-w-[172px] flex-col gap-1.5 rounded-md px-3.5 py-2.5 sm:min-w-[214px]"
          aria-live="polite"
        >
          <div className="flex items-baseline justify-between gap-4">
            <div className="flex items-baseline gap-1.5">
              <span
                className="font-mono-num text-2xl font-bold leading-none text-[#f8f0dd] sm:text-3xl"
                data-testid="hud-altitude"
              >
                {hud.altitudeMeters}m
              </span>
              <span className="font-mono-num text-[11px] font-medium text-[#b9ae98]">
                {hud.isEndless ? '/ ∞' : `/ ${hud.summitMeters}m`}
              </span>
            </div>
            <span
              className="font-mono-num text-xs font-semibold text-[#e2c27e]"
              data-testid="hud-timer"
            >
              {formatTimer(hud.elapsedSeconds)}
            </span>
          </div>

          {/* Slim brass ascent track */}
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#121515]">
            <div
              className="h-full bg-[#d9a248] transition-[width] duration-150"
              style={{ width: `${hud.progressPercent}%` }}
            />
          </div>

          <div className="flex items-center justify-between gap-2 text-[11px] text-[#cdc3ae]">
            <span className="truncate font-medium">{hud.zoneName}</span>
            <span className="font-mono-num shrink-0 text-[#b9ae98]">
              {hud.isEndless ? `Best ${hud.bestAltitudeMeters}m` : `${hud.progressPercent}%`}
            </span>
          </div>
        </div>

        {/* Top-right Unified Settings Button + Compact Dropdown */}
        <div ref={settingsRef} className="pointer-events-auto relative">
          <button
            type="button"
            tabIndex={0}
            aria-label="Game settings"
            aria-haspopup="menu"
            aria-expanded={isSettingsOpen}
            title="Settings"
            data-testid="settings-btn"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleSettings();
            }}
            className={`hud-icon-btn flex h-11 w-11 cursor-pointer items-center justify-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f6c971] sm:h-10 sm:w-10 ${
              isSettingsOpen ? 'border-[#ebcc8c] text-[#f6c971]' : 'text-[#e7dfc9] hover:text-[#f6c971]'
            }`}
          >
            <Settings
              className={`h-4 w-4 transition-transform duration-150 ${
                isSettingsOpen ? 'rotate-45' : ''
              }`}
            />
          </button>

          {isSettingsOpen && (
            <div
              role="menu"
              aria-label="Climb controls"
              data-testid="settings-dropdown"
              className="hud-plaque hud-dropdown-enter absolute right-0 top-12 z-20 flex min-w-[208px] flex-col gap-0.5 rounded-md p-1.5"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onCloseSettings();
                  onCheckpoint();
                }}
                className="flex min-h-[40px] w-full cursor-pointer items-center justify-between gap-4 rounded px-3 py-2 text-left text-xs font-semibold text-[#eee5d3] transition-colors duration-150 hover:bg-[#d6bd8c]/14 hover:text-[#f6c971] focus-visible:outline-2 focus-visible:outline-[#f6c971]"
              >
                <span className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
                  <Flag className="h-4 w-4 text-[#d9a248]" />
                  <span>Checkpoint</span>
                </span>
                <span className="font-mono-num text-[11px] text-[#a89f8d]">C</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={onToggleMute}
                className="flex min-h-[40px] w-full cursor-pointer items-center justify-between gap-4 rounded px-3 py-2 text-left text-xs font-semibold text-[#eee5d3] transition-colors duration-150 hover:bg-[#d6bd8c]/14 hover:text-[#f6c971] focus-visible:outline-2 focus-visible:outline-[#f6c971]"
              >
                <span className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
                  {hud.muted ? (
                    <VolumeX className="h-4 w-4 text-[#c2836a]" />
                  ) : (
                    <Volume2 className="h-4 w-4 text-[#d9a248]" />
                  )}
                  <span>{hud.muted ? 'Sound: Off' : 'Sound: On'}</span>
                </span>
                <span className="font-mono-num text-[11px] text-[#a89f8d]">M</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onCloseSettings();
                  onRestart();
                }}
                className="flex min-h-[40px] w-full cursor-pointer items-center justify-between gap-4 rounded px-3 py-2 text-left text-xs font-semibold text-[#eee5d3] transition-colors duration-150 hover:bg-[#d6bd8c]/14 hover:text-[#f6c971] focus-visible:outline-2 focus-visible:outline-[#f6c971]"
              >
                <span className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
                  <RotateCcw className="h-4 w-4 text-[#d9a248]" />
                  <span>Restart</span>
                </span>
                <span className="font-mono-num text-[11px] text-[#a89f8d]">R</span>
              </button>

              <div className="my-1 border-t border-[#d6bd8c]/18" role="separator" />

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onCloseSettings();
                  onPause();
                }}
                className="flex min-h-[40px] w-full cursor-pointer items-center justify-between gap-4 rounded px-3 py-2 text-left text-xs font-semibold text-[#eee5d3] transition-colors duration-150 hover:bg-[#d6bd8c]/14 hover:text-[#f6c971] focus-visible:outline-2 focus-visible:outline-[#f6c971]"
              >
                <span className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
                  <Pause className="h-4 w-4 text-[#d9a248]" />
                  <span>Pause</span>
                </span>
                <span className="font-mono-num text-[11px] text-[#a89f8d]">P</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Row: Transient Toast & Compact Checkpoint/Grip Readout */}
      <div className="flex items-end justify-between gap-3">
        <div className="hidden sm:block text-[11px] font-medium text-[#f2eadb]/85 title-text-shadow">
          {hud.difficulty === 'easy'
            ? 'Aim Hammer · Drag Push · A/D Lean · Space Hop'
            : 'Aim Hammer · Drag Push · C Checkpoint'}
        </div>

        {hud.toastText && (
          <div
            key={hud.toastId}
            className="hud-plaque mx-auto rounded-md px-3.5 py-1.5 text-xs font-medium text-[#f7ecd5] sm:mx-0"
            role="status"
          >
            {hud.toastText}
          </div>
        )}

        <div className="hud-plaque flex items-center gap-3 rounded-md px-3 py-1.5 text-[11px]">
          <span className="font-medium text-[#d5cbb6]">
            {hud.isEndless ? (
              <>Flag <span className="font-mono-num text-[#f6ecd7]">{hud.checkpointIndex}</span></>
            ) : (
              <>Flag <span className="font-mono-num text-[#f6ecd7]">{hud.checkpointIndex}/{hud.totalCheckpoints}</span></>
            )}
          </span>
          <span aria-hidden="true" className="text-[#696356]">·</span>
          <span
            className={`font-semibold ${
              hud.hammerTouching ? 'text-[#f2c15f]' : 'text-[#b7afa0]'
            }`}
          >
            {isSettingsOpen ? 'Paused' : hud.hammerTouching ? 'Grip Locked' : 'Free Swing'}
          </span>
        </div>
      </div>
    </div>
  );
}
