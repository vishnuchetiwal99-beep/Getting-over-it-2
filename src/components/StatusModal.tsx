import type { HudSnapshot } from '../game/types';

interface StatusModalProps {
  hud: HudSnapshot;
  onResume: () => void;
  onCheckpoint: () => void;
  onRestart: () => void;
  onTitle: () => void;
}

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  const d = Math.floor((seconds % 1) * 10);
  return `${m}:${String(s).padStart(2, '0')}.${d}`;
}

export function StatusModal({
  hud,
  onResume,
  onCheckpoint,
  onRestart,
  onTitle,
}: StatusModalProps) {
  const isVictory = hud.phase === 'victory';

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-[#0d1112]/62 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={isVictory ? 'Summit reached' : 'Game paused'}
    >
      <div className="modal-card flex w-full max-w-sm flex-col gap-5 rounded-lg p-6 text-[#f5efe2]">
        <div className="flex flex-col gap-1">
          <h2 className="font-display text-3xl font-bold leading-tight tracking-tight text-[#faf2e1]">
            {isVictory ? 'Summit Reached' : 'Climb Paused'}
          </h2>
          <p className="text-sm text-[#c8beaa]">
            {isVictory
              ? 'You stood tall at the golden beacon above the valley.'
              : `${hud.zoneName} · Checkpoint ${hud.checkpointIndex} of ${hud.totalCheckpoints}`}
          </p>
        </div>

        {/* Clean tabular stat strip */}
        <div className="grid grid-cols-3 gap-3 border-y border-[#d6bd8c]/22 py-3.5">
          <div className="flex flex-col gap-0.5">
            <span className="text-[11px] font-medium text-[#b5aa95]">
              {isVictory ? 'Clear Time' : 'Altitude'}
            </span>
            <span className="font-mono-num text-lg font-bold text-[#f4e4bf]">
              {isVictory ? formatTime(hud.elapsedSeconds) : `${hud.altitudeMeters}m`}
            </span>
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="text-[11px] font-medium text-[#b5aa95]">
              {isVictory ? 'Best Time' : hud.isEndless ? 'Best' : 'Progress'}
            </span>
            <span className="font-mono-num text-lg font-bold text-[#f4e4bf]">
              {isVictory && hud.bestTimeSeconds !== null
                ? formatTime(hud.bestTimeSeconds)
                : hud.isEndless
                  ? `${hud.bestAltitudeMeters}m`
                  : `${hud.progressPercent}%`}
            </span>
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="text-[11px] font-medium text-[#b5aa95]">Falls</span>
            <span className="font-mono-num text-lg font-bold text-[#f4e4bf]">
              {hud.falls}
            </span>
          </div>
        </div>

        {/* Actions */}
        <div className="flex flex-col gap-2.5">
          {isVictory ? (
            <button
              type="button"
              data-start="true"
              onClick={onRestart}
              className="brass-cta w-full cursor-pointer rounded-md px-5 py-2.5 text-sm font-bold"
            >
              Climb Again
            </button>
          ) : (
            <button
              type="button"
              onClick={onResume}
              className="brass-cta w-full cursor-pointer rounded-md px-5 py-2.5 text-sm font-bold"
            >
              Resume Climb
            </button>
          )}

          {!isVictory && (
            <button
              type="button"
              onClick={onCheckpoint}
              className="hud-icon-btn w-full cursor-pointer rounded-md px-5 py-2.5 text-sm font-semibold text-[#eee5d3]"
            >
              Last Checkpoint ({hud.checkpointName})
            </button>
          )}

          <div className="flex gap-2.5">
            {!isVictory && (
              <button
                type="button"
                onClick={onRestart}
                className="hud-icon-btn flex-1 cursor-pointer rounded-md px-4 py-2 text-xs font-semibold text-[#ddd4c1]"
              >
                Restart
              </button>
            )}
            <button
              type="button"
              onClick={onTitle}
              className="hud-icon-btn flex-1 cursor-pointer rounded-md px-4 py-2 text-xs font-semibold text-[#ddd4c1]"
            >
              Title Screen
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
