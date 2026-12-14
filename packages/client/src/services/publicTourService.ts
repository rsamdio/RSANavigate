/**
 * Zero-Database Public Tour Reader Service
 * Strictly handles public playback and showcase catalog consumption via Cloudflare R2 Edge CDN.
 * Guaranteed: Zero Firestore imports, zero Firebase Auth, zero AWS S3 client SDK.
 */

import {
  TourManifest,
  DOMSnapshot,
  DemoDocument,
  APP_R2_CONFIG
} from '@serverless-tour/common';
import { getR2Config } from './configService';
import { getIdbSnapshotAny, saveIdbSnapshot } from './indexedDbService';

const LOCAL_STORAGE_DEMOS_KEY = 'serverless_tour_demos_db';

function clearCachedManifest(demoIdOrSlug: string, slug?: string): void {
  try {
    localStorage.removeItem(`manifest_${demoIdOrSlug}`);
    if (slug && slug !== demoIdOrSlug) {
      localStorage.removeItem(`manifest_${slug}`);
    }
  } catch {}
}

function cacheManifest(demoIdOrSlug: string, manifest: TourManifest): void {
  try {
    localStorage.setItem(`manifest_${demoIdOrSlug}`, JSON.stringify(manifest));
    if (manifest.slug) {
      localStorage.setItem(`manifest_${manifest.slug}`, JSON.stringify(manifest));
    }
    if (manifest.demoId && manifest.demoId !== demoIdOrSlug) {
      localStorage.setItem(`manifest_${manifest.demoId}`, JSON.stringify(manifest));
    }
  } catch {}
}

function buildDraftManifestFromLocal(demoIdOrSlug: string): TourManifest | null {
  try {
    const localDemosRaw = localStorage.getItem(LOCAL_STORAGE_DEMOS_KEY);
    if (!localDemosRaw) return null;
    const demosMap: Record<string, DemoDocument> = JSON.parse(localDemosRaw);
    const demo = Object.values(demosMap).find((d) => d.id === demoIdOrSlug || d.slug === demoIdOrSlug);
    if (!demo) return null;

    const stepsRaw = localStorage.getItem('serverless_tour_steps_db');
    const stepsMap: Record<string, any[]> = stepsRaw ? JSON.parse(stepsRaw) : {};
    const rawSteps: any[] = Array.isArray(stepsMap[demo.id]) ? stepsMap[demo.id] : [];

    const byId = new Map(rawSteps.map((s) => [s.id, s]));
    const ordered: any[] = [];
    if (demo.stepOrder?.length) {
      for (const id of demo.stepOrder) {
        const step = byId.get(id);
        if (step) ordered.push(step);
      }
      for (const step of rawSteps) {
        if (!demo.stepOrder.includes(step.id)) ordered.push(step);
      }
    } else {
      ordered.push(...rawSteps);
    }

    return {
      version: '1.0.0',
      demoId: demo.id,
      slug: demo.slug,
      title: demo.title,
      description: demo.description,
      coverImageUrl: demo.coverImageUrl,
      isFeatured: demo.isFeatured,
      totalSteps: ordered.length,
      theme: demo.theme,
      displayMode: demo.displayMode || 'standard',
      showStepProgress: demo.showStepProgress ?? true,
      allowStepJumping: demo.allowStepJumping ?? true,
      globalDomModifications: demo.globalDomModifications,
      defaultStepSettings: demo.defaultStepSettings,
      publishedAt: new Date().toISOString(),
      steps: ordered.map((s: any, idx: number) => {
        // Force draft-local snapshot keys so Test Player never blocks on Edge GET/403
        // for screens that only exist in IndexedDB (R2 PUT may still be in flight / failed).
        const localSnap = `local://snapshots/${demo.id}/${s.id}`;
        const rawUrl = typeof s.snapshotUrl === 'string' ? s.snapshotUrl : '';
        const snapshotUrl =
          !rawUrl || rawUrl.startsWith('http') || rawUrl.includes('r2.cloudflarestorage.com')
            ? localSnap
            : rawUrl;
        return {
          stepId: s.id,
          stepIndex: idx,
          title: s.title,
          description: s.description,
          targetSelector: s.targetSelector,
          targetCoordinates: s.targetCoordinates,
          placement: s.placement,
          triggerType: s.triggerType,
          stepType: s.stepType,
          showBeacon: s.showBeacon,
          showSpotlight: s.showSpotlight,
          focusBackdrop: s.focusBackdrop,
          targetHighlight: s.targetHighlight,
          beaconConfig: s.beaconConfig,
          buttonText: s.buttonText,
          buttonLayout: s.buttonLayout,
          showBackButton: s.showBackButton,
          backButtonText: s.backButtonText,
          textAlign: s.textAlign,
          titleSize: s.titleSize,
          descriptionSize: s.descriptionSize,
          actions: s.actions,
          inputAction: s.inputAction,
          domModifications: s.domModifications,
          autoAdvanceSeconds: s.autoAdvanceSeconds,
          audioUrl: s.audioUrl,
          themeColor: s.themeColor,
          cardStyle: s.cardStyle,
          snapshotUrl
        };
      })
    };
  } catch {
    return null;
  }
}

/**
 * Load static Edge Catalog for Public Directory
 */
export async function loadPublicCatalog(): Promise<DemoDocument[]> {
  const r2Config = getR2Config();
  const baseUrl = (r2Config.publicUrl || APP_R2_CONFIG.publicUrl || 'https://nav.rsamdio.org').replace(/\/$/, '');
  const catalogUrl = `${baseUrl}/demos/catalog.json`;

  try {
    const res = await fetch(catalogUrl, { cache: 'no-cache' });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data)) {
        return data.map((item: any) => ({
          id: item.id || item.demoId,
          slug: item.slug,
          title: item.title || 'Interactive Guide',
          description: item.description || '',
          coverImageUrl: item.coverImageUrl,
          isFeatured: item.isFeatured,
          tags: item.tags || [],
          stepOrder: item.stepOrder || [],
          createdAt: item.createdAt || Date.now(),
          updatedAt: item.updatedAt || Date.now(),
          isPublished: true,
          publishedManifestUrl: item.publishedManifestUrl || item.manifestUrl
        } as DemoDocument));
      }
    }
  } catch (e) {
    console.warn('Edge catalog fetch notice:', e);
  }

  // Do not fall back to authoring localStorage — stale isPublished flags resurrect unpublished guides
  return [];
}

/**
 * Load static TourManifest for Zero-Database Public Player
 */
export async function loadPublicTourManifest(demoIdOrSlug: string, isPreview = false): Promise<TourManifest> {
  // Preview must always prefer live draft steps over a previously published cache.
  if (isPreview) {
    const draft = buildDraftManifestFromLocal(demoIdOrSlug);
    if (draft && draft.steps.length > 0) {
      return draft;
    }
  }

  const r2Config = getR2Config();
  const cleanPublicUrl = (r2Config.publicUrl || APP_R2_CONFIG.publicUrl || 'https://nav.rsamdio.org').replace(/\/$/, '');

  let sawNotFound = false;
  let sawNetworkFailure = false;

  // 1. Try R2 Direct ID URL (Network-First for live manifests)
  if (!isPreview && cleanPublicUrl) {
    const r2ManifestUrl = `${cleanPublicUrl}/demos/${demoIdOrSlug}/manifest.json`;
    try {
      const res = await fetch(r2ManifestUrl, { cache: 'no-cache', signal: AbortSignal.timeout(4000) });
      if (res.ok) {
        const manifest = (await res.json()) as TourManifest;
        cacheManifest(demoIdOrSlug, manifest);
        return manifest;
      }
      if (res.status === 404) {
        sawNotFound = true;
        clearCachedManifest(demoIdOrSlug);
      }
    } catch {
      sawNetworkFailure = true;
    }

    // 2. If accessing by custom slug, resolve against edge catalog.json
    try {
      const catalog = await loadPublicCatalog();
      const match = catalog.find((c) => c.slug === demoIdOrSlug || c.id === demoIdOrSlug);
      if (match) {
        const slugManifestUrl = `${cleanPublicUrl}/demos/${match.id}/manifest.json`;
        try {
          const res = await fetch(slugManifestUrl, { cache: 'no-cache', signal: AbortSignal.timeout(4000) });
          if (res.ok) {
            const manifest = (await res.json()) as TourManifest;
            cacheManifest(demoIdOrSlug, manifest);
            return manifest;
          }
          if (res.status === 404) {
            sawNotFound = true;
            clearCachedManifest(demoIdOrSlug, match.slug);
            clearCachedManifest(match.id, match.slug);
          }
        } catch {
          sawNetworkFailure = true;
        }
      } else if (sawNotFound) {
        // Resolved neither by direct ID nor catalog — treat as unpublished
        clearCachedManifest(demoIdOrSlug);
      }
    } catch {
      sawNetworkFailure = true;
    }
  }

  // 3. Offline-only fallback: use cached manifest when the network failed, never after a confirmed 404
  if (!isPreview && sawNetworkFailure && !sawNotFound) {
    const localCached = localStorage.getItem(`manifest_${demoIdOrSlug}`);
    if (localCached) {
      try {
        return JSON.parse(localCached);
      } catch {}
    }
  }

  // 4. Draft construction is preview-only. Public playback must not resurrect unpublished drafts.
  if (isPreview) {
    const draft = buildDraftManifestFromLocal(demoIdOrSlug);
    if (draft) {
      return draft;
    }
  }

  throw new Error(`Walkthrough "${demoIdOrSlug}" not found`);
}

/**
 * Fetch DOM Snapshot for a step with 0 database reads.
 * Network-first for published HTTP URLs; IndexedDB-first for draft/local:// keys (Test Player / Studio preview).
 */
export async function getDOMSnapshot(
  snapshotUrl?: string,
  demoId?: string,
  stepId?: string
): Promise<DOMSnapshot | null> {
  if (!snapshotUrl && !stepId) {
    return null;
  }

  const effectiveUrl = snapshotUrl || '';
  const isLocalDraftUrl =
    !effectiveUrl ||
    effectiveUrl.startsWith('local://') ||
    effectiveUrl.startsWith('idb://') ||
    !/^https?:\/\//i.test(effectiveUrl);

  const candidateKeys = [
    snapshotUrl,
    stepId,
    demoId && stepId ? `${demoId}_${stepId}` : null,
    demoId && stepId ? `local://snapshots/${demoId}/${stepId}` : null,
    stepId ? `step_${stepId}` : null
  ].filter(Boolean) as string[];

  const warmIdb = (snap: DOMSnapshot, extraKeys: string[] = []) => {
    for (const key of [...candidateKeys, ...extraKeys]) {
      saveIdbSnapshot(key, snap).catch(() => {});
    }
  };

  // Always probe IndexedDB first when we have step/demo keys — Test Player drafts live here.
  // (Previously an Edge 404 skipped IDB and left preview blank/hung after failed R2 PUTs.)
  const idbSnapEarly = await getIdbSnapshotAny(candidateKeys);
  if (idbSnapEarly) {
    if (isLocalDraftUrl) return idbSnapEarly;
    // For http URLs still prefer a warm IDB hit in preview/offline; network can refresh below.
  }

  // Draft / Test Player path: never probe Edge first — unpublished guides 404 and used to block IDB
  if (isLocalDraftUrl) {
    if (idbSnapEarly) return idbSnapEarly;
    return null;
  }

  // 1. Network-first from Edge CDN / R2 (published HTTP URLs only)
  if (effectiveUrl.startsWith('http')) {
    try {
      const res = await fetch(effectiveUrl, {
        cache: 'no-cache',
        signal: AbortSignal.timeout(8000)
      });
      if (res.ok) {
        const snap = (await res.json()) as DOMSnapshot;
        warmIdb(snap);
        return snap;
      }
    } catch (e) {
      console.warn('Snapshot fetch notice:', e);
    }
  }

  // 2. Speculative R2 key — only for published HTTP flows; a miss must NOT block IDB drafts
  if (demoId && stepId) {
    const r2Config = getR2Config();
    const cleanPublicUrl = (r2Config.publicUrl || APP_R2_CONFIG.publicUrl || 'https://nav.rsamdio.org').replace(/\/$/, '');
    const candidateR2Url = `${cleanPublicUrl}/demos/${demoId}/snapshots/${stepId}.json`;
    try {
      const res = await fetch(candidateR2Url, {
        cache: 'no-cache',
        signal: AbortSignal.timeout(8000)
      });
      if (res.ok) {
        const snap = (await res.json()) as DOMSnapshot;
        warmIdb(snap, [candidateR2Url]);
        return snap;
      }
    } catch {}
  }

  // 3. IndexedDB fallback (offline / draft / Edge miss)
  if (idbSnapEarly) return idbSnapEarly;
  const idbSnap = await getIdbSnapshotAny(candidateKeys);
  if (idbSnap) return idbSnap;

  return null;
}

/**
 * Create default starter snapshot fallback
 */
export const createDefaultBlankSnapshot = (stepId: string, title?: string, desc?: string): DOMSnapshot => ({
  id: `snap_${Date.now()}`,
  stepId,
  url: 'https://navigate.rsamdio.org',
  title: title || 'Interactive Guide Canvas',
  capturedAt: Date.now(),
  viewport: { width: 1280, height: 800, scrollX: 0, scrollY: 0 },
  styles: [
    `body { margin: 0; font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #f8fafc; min-height: 100vh; display: flex; align-items: center; justify-content: center; color: #0f172a; }
    .canvas-card { text-align: center; padding: 48px 32px; border: 2px dashed #cbd5e1; border-radius: 24px; max-width: 520px; background: white; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05); }
    .canvas-title { font-size: 20px; font-weight: 800; color: #0c3c60; margin: 0 0 8px 0; }
    .canvas-desc { font-size: 13px; color: #64748b; margin: 0; line-height: 1.5; }`
  ],
  html: `<!DOCTYPE html><html><head><title>Canvas</title></head><body><div id="starter-canvas-target" class="canvas-card"><h2 class="canvas-title">${title || 'Interactive Guide Canvas'}</h2><p class="canvas-desc">${desc || 'Click anywhere to target an element, or use the NAVIGATE Chrome Extension to record live website workflows.'}</p></div></body></html>`
});
