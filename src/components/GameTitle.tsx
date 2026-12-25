import type { DifficultyMode } from '../game/types';

interface GameTitleProps {
  difficulty: DifficultyMode;
  bestTimeSeconds: number | null;
  bannerHeightPx?: number;
  onSelectDifficulty: (mode: DifficultyMode) => void;
  onStart: () => void;
}

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function GameTitle({
  difficulty,
  bestTimeSeconds,
  bannerHeightPx = 0,
  onSelectDifficulty,
  onStart,
}: GameTitleProps) {
  return (
    <div
      className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-6 sm:p-10 lg:p-12 pt-[max(1.5rem,env(safe-area-inset-top))] pl-[max(1.5rem,env(safe-area-inset-left))] pr-[max(1.5rem,env(safe-area-inset-right))]"
      style={
        bannerHeightPx > 0
          ? { paddingBottom: `calc(max(1.5rem, env(safe-area-inset-bottom)) + ${bannerHeightPx}px)` }
          : undefined
      }
    >
      {/* Subtle unboxed corner atmospheric scrim so light typography reads cleanly over bright clouds */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed left-0 top-0 -z-10 h-[58%] w-full sm:h-[55%] sm:w-[62%]"
        style={{
          background:
            'radial-gradient(ellipse at 18% 18%, rgba(20, 28, 30, 0.52) 0%, rgba(20, 28, 30, 0.22) 48%, rgba(20, 28, 30, 0) 78%)',
        }}
      />
      {/* Upper-left negative-space anchor sitting over calm sunlit alpine sky */}
      <div className="pointer-events-auto flex max-w-md flex-col items-start gap-5">
        <div className="flex items-center gap-3.5">
          {/* Bespoke inline SVG alpine hammer & peak emblem */}
          <svg
            viewBox="0 0 56 56"
            className="h-12 w-12 shrink-0 drop-shadow-[0_4px_12px_rgba(12,16,18,0.55)]"
            aria-hidden="true"
          >
            <circle cx="28" cy="28" r="26" fill="#1e2425" fillOpacity="0.88" stroke="#e0b25a" strokeWidth="2" />
            <path d="M12 37 L24 19 L31 28 L37 21 L45 37 Z" fill="#5e6b68" stroke="#f0e5cc" strokeWidth="1.2" strokeLinejoin="round" />
            <path d="M24 19 L27.5 23.6 L21 25 Z" fill="#f5f2ea" />
            <line x1="17" y1="41" x2="36" y2="18" stroke="#c89254" strokeWidth="3.6" strokeLinecap="round" />
            <rect x="30" y="13" width="12" height="6.5" rx="1.4" transform="rotate(39 36 16.25)" fill="#d6dadd" stroke="#181b1d" strokeWidth="1.3" />
          </svg>
          <div>
            <h1 className="font-display text-4xl font-bold leading-none tracking-tight text-[#faf4e8] title-text-shadow sm:text-5xl">
              Getting over it 2
            </h1>
          </div>
        </div>

        <p className="max-w-sm text-sm leading-relaxed text-[#f2ece0] title-text-shadow sm:text-base">
          Swing your hammer, hook every ledge, and reach the golden ridge beacon. Easy mode includes checkpoints and steady grip.
        </p>

        {/* Functional segmented mode control */}
        <div
          role="group"
          aria-label="Climbing difficulty"
          className="hud-plaque inline-flex items-center gap-1 rounded-md p-1"
        >
          <button
            type="button"
            onClick={() => onSelectDifficulty('easy')}
            className={`whitespace-nowrap rounded px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              difficulty === 'easy'
                ? 'bg-[#d9a248] text-[#1a1308]'
                : 'text-[#dfd6c5] hover:text-white'
            }`}
          >
            Easy Climb
          </button>
          <button
            type="button"
            onClick={() => onSelectDifficulty('classic')}
            className={`whitespace-nowrap rounded px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              difficulty === 'classic'
                ? 'bg-[#d9a248] text-[#1a1308]'
                : 'text-[#dfd6c5] hover:text-white'
            }`}
          >
            Classic
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <button
            type="button"
            data-start="true"
            onClick={onStart}
            className="brass-cta cursor-pointer whitespace-nowrap rounded-md px-7 py-3 text-sm font-bold tracking-wide sm:text-base"
          >
            Start Climb
          </button>
          {bestTimeSeconds !== null && (
            <span className="font-mono-num text-xs font-semibold text-[#f5e7c9] title-text-shadow">
              Best {formatTime(bestTimeSeconds)}
            </span>
          )}
        </div>
      </div>

      {/* Single flat, borderless inline control hint strip */}
      <div className="flex items-center justify-center sm:justify-start">
        <p className="text-center text-xs font-medium tracking-wide text-[#f4ede0]/92 title-text-shadow sm:hidden">
          Touch &amp; Drag to Swing Hammer · Pull Back to Launch
        </p>
        <p className="hidden text-xs font-medium tracking-wide text-[#f4ede0]/92 title-text-shadow sm:block">
          Mouse or Touch Aim Hammer · Click &amp; Drag Push · A/D Lean · Space Hop · C Checkpoint · P Pause
        </p>
      </div>
    </div>
  );
}
