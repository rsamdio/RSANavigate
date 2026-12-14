/**
 * Localhost ↔ production write guards.
 *
 * Studio on localhost uses the same Firebase project + R2 bucket as navigate.rsamdio.org
 * (bundled APP_* defaults). Publish / unpublish / delete / catalog sync from localhost
 * therefore rewrite the live Edge CDN. Block those ops unless explicitly opted in.
 */

import { APP_FIREBASE_CONFIG, APP_R2_PUBLIC_URL } from '@serverless-tour/common';
import { getFirebaseConfig, getR2Config } from '../services/configService';

export type EdgeWriteKind = 'publish' | 'unpublish' | 'delete' | 'catalog';

export function isLocalDevHost(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname;
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
}

export function isConnectedToProductionBackend(): boolean {
  const projectId = getFirebaseConfig().projectId || APP_FIREBASE_CONFIG.projectId;
  const publicUrl = (getR2Config().publicUrl || APP_R2_PUBLIC_URL || '').replace(/\/$/, '');
  const prodR2 = (APP_R2_PUBLIC_URL || '').replace(/\/$/, '');
  return (
    projectId === APP_FIREBASE_CONFIG.projectId ||
    publicUrl === prodR2 ||
    publicUrl.includes('nav.rsamdio.org')
  );
}

/** Opt-in escape hatch: VITE_ALLOW_PROD_WRITES=true in local .env */
export function allowProdWritesFromLocalhost(): boolean {
  return import.meta.env.VITE_ALLOW_PROD_WRITES === 'true';
}

export function isLocalhostProdWriteRisk(): boolean {
  return isLocalDevHost() && isConnectedToProductionBackend();
}

/**
 * Throws if a localhost session would mutate live Edge (R2 catalog / manifests).
 * Firestore draft saves are intentionally not blocked so authors can still iterate locally —
 * but Edge publish paths must not run against production without an explicit opt-in.
 */
export function assertEdgeWriteAllowed(kind: EdgeWriteKind): void {
  if (!isLocalhostProdWriteRisk()) return;
  if (allowProdWritesFromLocalhost()) {
    console.warn(
      `[NAVIGATE] Localhost ${kind} against production backend allowed via VITE_ALLOW_PROD_WRITES=true`
    );
    return;
  }
  throw new Error(
    `Blocked: ${kind} from localhost would overwrite live Edge data ` +
      `(Firebase project "${getFirebaseConfig().projectId}", R2 "${getR2Config().publicUrl}"). ` +
      `Publish from https://navigate.rsamdio.org, or set VITE_ALLOW_PROD_WRITES=true only when you intentionally need it.`
  );
}

export function localhostProdRiskMessage(): string {
  return (
    'Local Studio is connected to the live Firebase/R2 backend. ' +
    'Saves update production drafts; Publish / Unpublish / Delete are blocked unless VITE_ALLOW_PROD_WRITES=true.'
  );
}
