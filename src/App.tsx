import { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { SummitGameEngine } from './game/engine';
import { alpineAds } from './game/ads';
import type { HudSnapshot } from './game/types';
import { GameTitle } from './components/GameTitle';
import { GameHud } from './components/GameHud';
import { StatusModal } from './components/StatusModal';

const BACKDROP_URL = '/src/assets/images/alpine_mountain_backdrop_1797655919011.jpg';

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  altitudeMeters: 0,
  summitMeters: 999999,
  maxAltitudeMeters: 0,
  zoneName: 'Base Camp',
  progressPercent: 0,
  elapsedSeconds: 0,
  bestTimeSeconds: null,
  checkpointIndex: 1,
  totalCheckpoints: 2,
  checkpointName: 'Base Camp',
  hammerTouching: false,
  bodyGrounded: true,
  falls: 0,
  muted: false,
  difficulty: 'easy',
  toastText: null,
  toastId: 0,
  isEndless: true,
  bestAltitudeMeters: 0,
  menuPaused: false,
};

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<SummitGameEngine | null>(null);
  const startingAdRef = useRef(false);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [bannerHeightPx, setBannerHeightPx] = useState(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const autoStart = new URLSearchParams(window.location.search).get('autostart') === '1';
    const engine = new SummitGameEngine(canvas, BACKDROP_URL, setHud, autoStart);
    engineRef.current = engine;

    // Initialize native Google AdMob SDK and show adaptive Banner ad anytime on Android/iOS builds
    const unsubscribeBanner = alpineAds.subscribeBannerHeight(setBannerHeightPx);
    void alpineAds.initialize().then(() => alpineAds.showBanner());

    // Handle Android APK hardware back button and background/ad switch pause
    let removeStateListener: (() => void) | null = null;
    let removeBackListener: (() => void) | null = null;
    if (Capacitor.isNativePlatform()) {
      void CapApp.addListener('appStateChange', ({ isActive }) => {
        if (!isActive) {
          engineRef.current?.pauseForSystem();
        }
      }).then((handle) => {
        removeStateListener = () => void handle.remove();
      });

      void CapApp.addListener('backButton', () => {
        const current = engineRef.current;
        if (!current) return;
        const phase = current.getPhase();
        if (phase === 'playing' || phase === 'paused') {
          current.togglePause();
        } else if (phase === 'victory') {
          current.returnToTitle();
        } else {
          void CapApp.exitApp();
        }
      }).then((handle) => {
        removeBackListener = () => void handle.remove();
      });
    }

    return () => {
      unsubscribeBanner();
      removeStateListener?.();
      removeBackListener?.();
      void alpineAds.hideBanner();
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleStartWithAd = () => {
    if (startingAdRef.current) return;
    startingAdRef.current = true;
    void alpineAds.showStartInterstitial().finally(() => {
      startingAdRef.current = false;
      engineRef.current?.startClimb();
    });
  };

  return (
    <main className="relative h-full w-full overflow-hidden bg-[#1f292b]">
      {/* Isolated full-bleed live game canvas */}
      <canvas
        ref={canvasRef}
        data-testid="game-canvas"
        aria-label="Getting over it 2 game arena"
        className="block h-full w-full cursor-crosshair touch-none select-none"
      />

      {hud.phase === 'title' && (
        <GameTitle
          difficulty={hud.difficulty}
          bestTimeSeconds={hud.bestTimeSeconds}
          bannerHeightPx={bannerHeightPx}
          onSelectDifficulty={(mode) => engineRef.current?.setDifficulty(mode)}
          onStart={handleStartWithAd}
        />
      )}

      {(hud.phase === 'playing' || hud.phase === 'paused' || hud.phase === 'victory') && (
        <GameHud
          hud={hud}
          bannerHeightPx={bannerHeightPx}
          onToggleSettings={() => engineRef.current?.setMenuPaused(!hud.menuPaused)}
          onCloseSettings={() => engineRef.current?.setMenuPaused(false)}
          onCheckpoint={() => engineRef.current?.returnToCheckpoint()}
          onToggleMute={() => engineRef.current?.toggleMute()}
          onRestart={() => engineRef.current?.restartClimb()}
          onPause={() => engineRef.current?.togglePause()}
        />
      )}

      {(hud.phase === 'paused' || hud.phase === 'victory') && (
        <StatusModal
          hud={hud}
          onResume={() => engineRef.current?.togglePause()}
          onCheckpoint={() => engineRef.current?.returnToCheckpoint()}
          onRestart={() => engineRef.current?.restartClimb()}
          onTitle={() => engineRef.current?.returnToTitle()}
        />
      )}
    </main>
  );
}
