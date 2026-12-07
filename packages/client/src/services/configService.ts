import { FirebaseConfig, PublicR2Config, APP_FIREBASE_CONFIG, APP_R2_CONFIG } from '@serverless-tour/common';

const CONFIG_STORAGE_KEY_FIREBASE = 'serverless_tour_firebase_config';
const CONFIG_STORAGE_KEY_R2 = 'serverless_tour_r2_config';

function sanitizePublicR2(raw: Partial<PublicR2Config> | Record<string, unknown>): PublicR2Config {
  const bucketName = typeof raw.bucketName === 'string' ? raw.bucketName : APP_R2_CONFIG.bucketName;
  const publicUrl = typeof raw.publicUrl === 'string' ? raw.publicUrl : APP_R2_CONFIG.publicUrl;
  return { bucketName, publicUrl };
}

export function getFirebaseConfig(): FirebaseConfig {
  const stored = localStorage.getItem(CONFIG_STORAGE_KEY_FIREBASE);
  if (stored) {
    try {
      return JSON.parse(stored);
    } catch {
      // Fallback to static config
    }
  }

  return {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY || APP_FIREBASE_CONFIG.apiKey,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || APP_FIREBASE_CONFIG.authDomain,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || APP_FIREBASE_CONFIG.projectId,
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || APP_FIREBASE_CONFIG.storageBucket,
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || APP_FIREBASE_CONFIG.messagingSenderId,
    appId: import.meta.env.VITE_FIREBASE_APP_ID || APP_FIREBASE_CONFIG.appId
  };
}

export function saveFirebaseConfig(config: FirebaseConfig): void {
  localStorage.setItem(CONFIG_STORAGE_KEY_FIREBASE, JSON.stringify(config));
}

/**
 * Returns public R2 CDN settings only. Write credentials live exclusively in Cloud Functions.
 */
export function getR2Config(): PublicR2Config {
  const stored = localStorage.getItem(CONFIG_STORAGE_KEY_R2);
  if (stored) {
    try {
      return sanitizePublicR2(JSON.parse(stored));
    } catch {
      // Fallback to static config
    }
  }

  return {
    bucketName: import.meta.env.VITE_R2_BUCKET_NAME || APP_R2_CONFIG.bucketName,
    publicUrl: import.meta.env.VITE_R2_PUBLIC_URL || APP_R2_CONFIG.publicUrl
  };
}

export function saveR2Config(config: PublicR2Config): void {
  localStorage.setItem(CONFIG_STORAGE_KEY_R2, JSON.stringify(sanitizePublicR2(config)));
}

export function isFirebaseConfigured(): boolean {
  const cfg = getFirebaseConfig();
  return Boolean(cfg.apiKey && cfg.projectId && cfg.appId);
}

export function isR2Configured(): boolean {
  const cfg = getR2Config();
  return Boolean(cfg.publicUrl);
}
