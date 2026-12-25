import { Capacitor } from '@capacitor/core';
import {
  AdMob,
  BannerAdPluginEvents,
  BannerAdPosition,
  BannerAdSize,
} from '@capacitor-community/admob';
import { ADMOB_CONFIG } from './adConfig';

type BannerListener = (heightPx: number) => void;

class AlpineAdsService {
  private initialized = false;
  private bannerVisible = false;
  private bannerListenersBound = false;
  private bannerHeightPx = 0;
  private bannerListeners = new Set<BannerListener>();
  private interstitialReady = false;
  private rewardedReady = false;
  private initPromise: Promise<void> | null = null;

  /** True only when running inside the compiled native Android / iOS APK wrapper. */
  isNativeAdMobAvailable(): boolean {
    return typeof window !== 'undefined' && Capacitor.isNativePlatform();
  }

  private setBannerHeight(heightPx: number): void {
    const cleanHeight = Number.isFinite(heightPx) && heightPx > 0 ? Math.round(heightPx) : 0;
    if (this.bannerHeightPx === cleanHeight) return;
    this.bannerHeightPx = cleanHeight;
    for (const listener of this.bannerListeners) {
      listener(cleanHeight);
    }
  }

  subscribeBannerHeight(listener: BannerListener): () => void {
    this.bannerListeners.add(listener);
    listener(this.bannerHeightPx);
    return () => {
      this.bannerListeners.delete(listener);
    };
  }

  private bindBannerListeners(): void {
    if (this.bannerListenersBound || !this.isNativeAdMobAvailable()) return;
    this.bannerListenersBound = true;

    void AdMob.addListener(BannerAdPluginEvents.SizeChanged, (info) => {
      this.setBannerHeight(info?.height ?? 0);
    });
    void AdMob.addListener(BannerAdPluginEvents.FailedToLoad, () => {
      this.setBannerHeight(0);
    });
  }

  /** Initializes the native AdMob SDK and preloads Interstitial & Rewarded ads. Safe no-op on web browsers. */
  initialize(): Promise<void> {
    if (this.initialized) return Promise.resolve();
    if (this.initPromise) return this.initPromise;
    if (!this.isNativeAdMobAvailable()) return Promise.resolve();

    this.initPromise = (async () => {
      try {
        await AdMob.initialize();
        this.initialized = true;
        this.bindBannerListeners();

        // Preload start-screen interstitial and rewarded video immediately
        void this.preloadInterstitial();
        void this.preloadRewarded();
      } catch {
        this.initialized = false;
      } finally {
        this.initPromise = null;
      }
    })();

    return this.initPromise;
  }

  /** Displays the adaptive Banner ad at the bottom of the screen on native mobile builds. */
  async showBanner(): Promise<boolean> {
    if (!this.isNativeAdMobAvailable()) return false;

    try {
      await this.initialize();
      await AdMob.showBanner({
        adId: ADMOB_CONFIG.bannerId,
        adSize: BannerAdSize.ADAPTIVE_BANNER,
        position: BannerAdPosition.BOTTOM_CENTER,
        margin: 0,
      });
      this.bannerVisible = true;
      return true;
    } catch {
      return false;
    }
  }

  async hideBanner(): Promise<void> {
    if (!this.isNativeAdMobAvailable() || !this.bannerVisible) return;
    try {
      await AdMob.hideBanner();
      this.bannerVisible = false;
      this.setBannerHeight(0);
    } catch {
      // Ignore native bridge teardown errors
    }
  }

  async preloadInterstitial(): Promise<boolean> {
    if (!this.isNativeAdMobAvailable()) return false;
    try {
      await this.initialize();
      await AdMob.prepareInterstitial({
        adId: ADMOB_CONFIG.interstitialId,
      });
      this.interstitialReady = true;
      return true;
    } catch {
      this.interstitialReady = false;
      return false;
    }
  }

  /**
   * Shows the start-game Interstitial ad on native Android/iOS builds.
   * Always resolves cleanly (never blocks gameplay) in web browsers or when offline.
   */
  async showStartInterstitial(): Promise<boolean> {
    if (!this.isNativeAdMobAvailable()) return false;

    try {
      await this.initialize();
      if (!this.interstitialReady) {
        const prepared = await this.preloadInterstitial();
        if (!prepared) return false;
      }
      await AdMob.showInterstitial();
      this.interstitialReady = false;
      void this.preloadInterstitial();
      return true;
    } catch {
      this.interstitialReady = false;
      void this.preloadInterstitial();
      return false;
    }
  }

  async preloadRewarded(): Promise<boolean> {
    if (!this.isNativeAdMobAvailable()) return false;
    try {
      await this.initialize();
      await AdMob.prepareRewardVideoAd({
        adId: ADMOB_CONFIG.rewardedId,
      });
      this.rewardedReady = true;
      return true;
    } catch {
      this.rewardedReady = false;
      return false;
    }
  }

  /** Shows the Rewarded ad unit and resolves whether the player earned the reward. */
  async showRewardedAd(): Promise<{ rewarded: boolean }> {
    if (!this.isNativeAdMobAvailable()) return { rewarded: false };

    try {
      await this.initialize();
      if (!this.rewardedReady) {
        const prepared = await this.preloadRewarded();
        if (!prepared) return { rewarded: false };
      }
      const result = await AdMob.showRewardVideoAd();
      this.rewardedReady = false;
      void this.preloadRewarded();
      return { rewarded: Boolean(result) };
    } catch {
      this.rewardedReady = false;
      void this.preloadRewarded();
      return { rewarded: false };
    }
  }
}

export const alpineAds = new AlpineAdsService();
