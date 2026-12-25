/**
 * Google AdMob configuration (Android / iOS native wrapper via Capacitor AdMob).
 * Note: AdMob IDs are public client unit identifiers (not server secrets),
 * and can also be overridden via VITE_ADMOB_* environment variables.
 *
 * Important: Google AdMob App IDs use a tilde (`~`) separator, e.g.
 * `ca-app-pub-7281786492717514~2778604248`.
 *
 * AndroidManifest.xml meta-data entry for native builds:
 * <meta-data
 *   android:name="com.google.android.gms.ads.APPLICATION_ID"
 *   android:value="ca-app-pub-7281786492717514~2778604248" />
 */
export interface AdMobConfig {
  appId: string;
  bannerId: string;
  interstitialId: string;
  rewardedId: string;
}

const env = (typeof import.meta !== 'undefined' && import.meta.env) || ({} as Record<string, string | undefined>);

export const ADMOB_CONFIG: AdMobConfig = {
  appId: env.VITE_ADMOB_APP_ID || 'ca-app-pub-7281786492717514~2778604248',
  bannerId: env.VITE_ADMOB_BANNER_ID || 'ca-app-pub-7281786492717514/9890148369',
  interstitialId: env.VITE_ADMOB_INTERSTITIAL_ID || 'ca-app-pub-7281786492717514/8385495005',
  rewardedId: env.VITE_ADMOB_REWARDED_ID || 'ca-app-pub-7281786492717514/5750121373',
};
