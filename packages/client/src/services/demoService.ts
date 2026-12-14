import {
  DemoDocument,
  StepDocument,
  TourManifest,
  StepManifest,
  DOMSnapshot,
  APP_INDEXNOW_CONFIG
} from '@serverless-tour/common';
import {
  collection,
  doc,
  getDocs,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  onSnapshot,
  writeBatch
} from 'firebase/firestore';
import {
  db,
  auth,
  storage,
  callGetPresignedUploadUrl,
  callPublishTourManifest,
  callUnpublishTourManifest,
  uploadSnapshotToFirebaseStorage,
  downloadSnapshotFromFirebaseStorage,
  deleteDemoFromFirebaseStorage,
  callDeleteTourAssets
} from './firebase';
import { getR2Config, isR2Configured, isFirebaseConfigured } from './configService';
import {
  getIdbSnapshot,
  saveIdbSnapshot,
  getIdbSnapshotAny,
  getAllIdbSnapshotsForDemo,
  getIdbDraft,
  saveIdbDraft,
  deleteIdbDraft,
  deleteIdbSnapshotsForDemo
} from './indexedDbService';
import { assertEdgeWriteAllowed } from '../utils/envGuard';

const LOCAL_STORAGE_DEMOS_KEY = 'serverless_tour_demos_db';
const LOCAL_STORAGE_STEPS_KEY = 'serverless_tour_steps_db';
const LOCAL_STORAGE_SNAPSHOTS_KEY = 'serverless_tour_snapshots_db';
/** Persisted denylist so deleted guides cannot be resurrected after re-login / new tabs. */
const DELETED_DEMOS_KEY = 'navigate_deleted_demos_tombstones';
/** Legacy session-only key (migrated into localStorage on read). */
const DELETED_DEMOS_SESSION_KEY = 'navigate_deleted_demos_tombstones';

type DeletedTombstoneMap = Record<string, number>;

function readDeletedTombstones(): DeletedTombstoneMap {
  const map: DeletedTombstoneMap = {};
  try {
    const raw = localStorage.getItem(DELETED_DEMOS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const id of parsed) {
          if (typeof id === 'string' && id) map[id] = Date.now();
        }
      } else if (parsed && typeof parsed === 'object') {
        for (const [id, ts] of Object.entries(parsed)) {
          if (id) map[id] = typeof ts === 'number' ? ts : Date.now();
        }
      }
    }
  } catch {}
  // Migrate any leftover session tombstones into durable storage
  try {
    const sessionRaw = sessionStorage.getItem(DELETED_DEMOS_SESSION_KEY);
    if (sessionRaw) {
      const list: string[] = JSON.parse(sessionRaw);
      let changed = false;
      for (const id of list) {
        if (id && !map[id]) {
          map[id] = Date.now();
          changed = true;
        }
      }
      if (changed) writeDeletedTombstones(map);
      sessionStorage.removeItem(DELETED_DEMOS_SESSION_KEY);
    }
  } catch {}
  return map;
}

function writeDeletedTombstones(map: DeletedTombstoneMap): void {
  try {
    localStorage.setItem(DELETED_DEMOS_KEY, JSON.stringify(map));
  } catch {}
}

/**
 * Check if a demo ID was deleted (durable tombstone; survives re-login).
 */
export function isDemoDeleted(demoId: string): boolean {
  if (!demoId) return false;
  try {
    return Boolean(readDeletedTombstones()[demoId]);
  } catch {
    return false;
  }
}

/**
 * Record a durable tombstone so delayed Firestore/local merges cannot resurrect the guide.
 */
export function markDemoDeleted(demoId: string): void {
  if (!demoId) return;
  try {
    const map = readDeletedTombstones();
    map[demoId] = Date.now();
    writeDeletedTombstones(map);
  } catch {}
}

function clearDemoDeletedTombstone(demoId: string): void {
  if (!demoId) return;
  try {
    const map = readDeletedTombstones();
    if (!(demoId in map)) return;
    delete map[demoId];
    writeDeletedTombstones(map);
  } catch {}
}

/**
 * Reserved URL slugs that must not collide with system routes in App.tsx
 */
export const RESERVED_SLUGS = ['admin', 'view', 'auth', 'studio', 'terms', 'privacy', 'login', 'api', 'static'];

/**
 * Validate a custom slug for format + reserved routes.
 * Pass excludeDemoId when editing an existing guide to allow keeping its own slug.
 */
export function validateSlug(slug: string, excludeDemoId?: string): { valid: boolean; reason?: string } {
  if (!slug || slug.trim().length === 0) {
    return { valid: false, reason: 'Slug cannot be empty.' };
  }
  const clean = slug.trim().toLowerCase();
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(clean)) {
    return { valid: false, reason: 'Slug can only contain lowercase letters, numbers, and hyphens (no leading/trailing hyphen).' };
  }
  if (RESERVED_SLUGS.includes(clean)) {
    return { valid: false, reason: `"${clean}" is a reserved system path. Try "${clean}-guide" instead.` };
  }
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_DEMOS_KEY);
    if (raw) {
      const map: Record<string, DemoDocument> = JSON.parse(raw);
      const collision = Object.values(map).find(
        (d) => d.slug === clean && d.id !== excludeDemoId && !isDemoDeleted(d.id)
      );
      if (collision) {
        return { valid: false, reason: `Slug "${clean}" is already used by another guide.` };
      }
    }
  } catch {}
  return { valid: true };
}

/** Auto-suffix -2, -3, … until the slug is unique in local cache (and optionally Firestore later). */
export async function ensureUniqueSlug(baseSlug: string, excludeDemoId?: string): Promise<string> {
  let candidate = baseSlug;
  let n = 2;
  while (true) {
    const result = validateSlug(candidate, excludeDemoId);
    if (result.valid) {
      if (db && isFirebaseConfigured()) {
        try {
          const q = query(collection(db, 'demos'), where('slug', '==', candidate));
          const snap = await getDocs(q);
          const taken = snap.docs.some((d) => d.id !== excludeDemoId);
          if (!taken) return candidate;
        } catch {
          return candidate;
        }
      } else {
        return candidate;
      }
    }
    candidate = `${baseSlug}-${n}`;
    n += 1;
    if (n > 100) return `${baseSlug}-${Date.now().toString(36)}`;
  }
}

// Local change listeners for offline cache synchronization
const localChangeListeners: Set<() => void> = new Set();
function notifyLocalChange() {
  localChangeListeners.forEach((fn) => fn());
}

/**
 * Get all demos
 */
export async function getDemos(authorId?: string, options?: { isSuperAdmin?: boolean }): Promise<DemoDocument[]> {
  const firestoreDemos: DemoDocument[] = [];
  const isSuperAdmin = options?.isSuperAdmin === true;
  if (db && isFirebaseConfigured()) {
    try {
      const q =
        authorId && !isSuperAdmin
          ? query(collection(db, 'demos'), where('authorId', '==', authorId), orderBy('updatedAt', 'desc'))
          : query(collection(db, 'demos'), orderBy('updatedAt', 'desc'));
      const snapshot = await getDocs(q);
      firestoreDemos.push(
        ...snapshot.docs
          .filter((d) => !isDemoDeleted(d.id))
          .map((d) => ({ id: d.id, ...d.data() } as DemoDocument))
      );
    } catch (e) {
      console.warn('Firestore fetch failed, using local store:', e);
    }
  }

  const raw = localStorage.getItem(LOCAL_STORAGE_DEMOS_KEY);
  if (!raw) return firestoreDemos;
  try {
    const map: Record<string, DemoDocument> = JSON.parse(raw);
    for (const localDemo of Object.values(map)) {
      if (isDemoDeleted(localDemo.id)) continue;
      if (authorId && !isSuperAdmin && localDemo.authorId && localDemo.authorId !== authorId && localDemo.authorId !== 'local_creator') {
        continue;
      }
      if (!firestoreDemos.some((d) => d.id === localDemo.id)) {
        firestoreDemos.push(localDemo);
      }
    }
  } catch {}
  return firestoreDemos.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

/**
 * Subscribe to realtime demo updates
 */
export function subscribeDemos(
  authorId: string | undefined,
  callback: (demos: DemoDocument[]) => void,
  options?: { isSuperAdmin?: boolean }
): () => void {
  const isSuperAdmin = options?.isSuperAdmin === true;

  const mergeLocalDemos = (firestoreDemos: DemoDocument[]): DemoDocument[] => {
    const combined = [...firestoreDemos];
    const raw = localStorage.getItem(LOCAL_STORAGE_DEMOS_KEY);
    if (raw) {
      try {
        const localMap: Record<string, DemoDocument> = JSON.parse(raw);
        for (const localDemo of Object.values(localMap)) {
          if (isDemoDeleted(localDemo.id)) continue;
          if (
            authorId &&
            !isSuperAdmin &&
            localDemo.authorId &&
            localDemo.authorId !== authorId &&
            localDemo.authorId !== 'local_creator'
          ) {
            continue;
          }
          const exists = combined.some((d) => d.id === localDemo.id || (d.slug && d.slug === localDemo.slug));
          if (!exists) {
            // Show local-only drafts in the dashboard, but NEVER auto-upload them to Firestore.
            // Auto setDoc here raced with deleteTourAssets and resurrected deleted guides.
            combined.push(localDemo);
          }
        }
      } catch {}
    }
    return combined.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  };

  if (db && isFirebaseConfigured()) {
    const q =
      authorId && !isSuperAdmin
        ? query(collection(db, 'demos'), where('authorId', '==', authorId))
        : collection(db, 'demos');

    let currentFirestoreDemos: DemoDocument[] = [];
    const unsub = onSnapshot(
      q,
      (snapshot) => {
        currentFirestoreDemos = snapshot.docs
          .filter((d) => !isDemoDeleted(d.id))
          .map((d) => ({ id: d.id, ...d.data() } as DemoDocument));
        callback(mergeLocalDemos(currentFirestoreDemos));
      },
      (err) => {
        console.warn('Firestore subscription notice, falling back to local store:', err);
        callback(mergeLocalDemos([]));
      }
    );

    const onLocal = () => {
      callback(mergeLocalDemos(currentFirestoreDemos));
    };
    localChangeListeners.add(onLocal);

    return () => {
      unsub();
      localChangeListeners.delete(onLocal);
    };
  }

  const update = () => {
    callback(mergeLocalDemos([]));
  };

  update();
  localChangeListeners.add(update);
  return () => localChangeListeners.delete(update);
}

/**
 * Get a specific demo by ID
 */
/**
 * Helper to generate URL-safe slug from title.
 * Automatically appends '-guide' if the generated slug collides with a reserved system route.
 */
export function generateSlugFromTitle(title: string): string {
  const raw = title
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return RESERVED_SLUGS.includes(raw) ? `${raw}-guide` : raw;
}

/**
 * Fetch a single Demo by ID or Slug
 */
/**
 * Pick the freshest demo document among candidates (by updatedAt).
 * Used so publish/read paths never silently prefer a stale Firestore draft over a newer local save.
 */
function pickFreshestDemo(...candidates: Array<DemoDocument | null | undefined>): DemoDocument | null {
  let best: DemoDocument | null = null;
  for (const candidate of candidates) {
    if (!candidate?.id) continue;
    if (isDemoDeleted(candidate.id)) continue;
    if (!best || (candidate.updatedAt || 0) >= (best.updatedAt || 0)) {
      best = candidate;
    }
  }
  return best;
}

export async function getDemo(demoIdOrSlug: string): Promise<DemoDocument | null> {
  if (isDemoDeleted(demoIdOrSlug)) return null;

  let firestoreDemo: DemoDocument | null = null;
  if (db && isFirebaseConfigured()) {
    try {
      const docRef = doc(db, 'demos', demoIdOrSlug);
      const snapshot = await getDoc(docRef);
      if (snapshot.exists()) {
        firestoreDemo = { id: snapshot.id, ...snapshot.data() } as DemoDocument;
      } else {
        // Check by slug in Firestore
        const q = query(collection(db, 'demos'), where('slug', '==', demoIdOrSlug));
        const qSnap = await getDocs(q);
        if (!qSnap.empty) {
          const first = qSnap.docs[0];
          firestoreDemo = { id: first.id, ...first.data() } as DemoDocument;
        }
      }
    } catch (e) {
      console.warn('Firestore getDoc/query failed:', e);
    }
  }

  let localDemo: DemoDocument | null = null;
  const raw = localStorage.getItem(LOCAL_STORAGE_DEMOS_KEY);
  if (raw) {
    try {
      const map: Record<string, DemoDocument> = JSON.parse(raw);
      localDemo =
        map[demoIdOrSlug] ||
        Object.values(map).find((d) => d.slug === demoIdOrSlug) ||
        (firestoreDemo ? map[firestoreDemo.id] : undefined) ||
        null;
    } catch {}
  }

  let idbDemo: DemoDocument | null = null;
  try {
    const idbDraft = await getIdbDraft(demoIdOrSlug);
    if (idbDraft?.demo) idbDemo = idbDraft.demo;
    if (!idbDemo && firestoreDemo?.id) {
      const byId = await getIdbDraft(firestoreDemo.id);
      if (byId?.demo) idbDemo = byId.demo;
    }
  } catch {}

  const best = pickFreshestDemo(firestoreDemo, localDemo, idbDemo);
  if (best && isDemoDeleted(best.id)) return null;
  return best;
}

/**
 * Create a new Demo
 */
export async function createDemo(
  title: string,
  description = '',
  authorId = 'author_admin_local',
  authorEmail = ''
): Promise<DemoDocument> {
  const demoId = `demo_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 6)}`;
  const baseSlug = generateSlugFromTitle(title) || demoId;
  const slug = await ensureUniqueSlug(baseSlug, demoId);
  const newDemo: DemoDocument = {
    id: demoId,
    title,
    slug,
    description,
    authorId,
    authorEmail,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    stepOrder: [],
    isPublished: false,
    tags: ['Draft'],
    theme: {
      primaryColor: '#0c3c60',
      badgeColor: '#38bdf8',
      showBackdrop: true,
      showStepCount: true,
      pulseAnimation: true
    },
    defaultStepSettings: {
      stepType: 'tooltip',
      themeColor: '#0c3c60',
      tooltipDefaults: {
        cardStyle: 'solid',
        placement: 'bottom',
        targetHighlight: 'none',
        focusBackdrop: 'none',
        showBeacon: true,
        beaconConfig: {
          alignment: 'center',
          style: 'pulse'
        }
      },
      beaconDefaults: {
        alignment: 'center',
        style: 'pulse',
        targetHighlight: 'none',
        focusBackdrop: 'none'
      },
      modalDefaults: {
        cardStyle: 'solid',
        focusBackdrop: 'dim'
      },
      cardStyle: 'solid',
      focusBackdrop: 'none',
      targetHighlight: 'none',
      placement: 'bottom',
      showBeacon: true,
      beaconConfig: {
        alignment: 'center',
        style: 'pulse'
      }
    }
  };

  if (db && isFirebaseConfigured()) {
    try {
      await setDoc(doc(db, 'demos', demoId), newDemo);
      return newDemo;
    } catch (e) {
      console.warn('Firestore createDemo failed, saving locally:', e);
    }
  }

  const raw = localStorage.getItem(LOCAL_STORAGE_DEMOS_KEY);
  const map: Record<string, DemoDocument> = raw ? JSON.parse(raw) : {};
  map[demoId] = newDemo;
  localStorage.setItem(LOCAL_STORAGE_DEMOS_KEY, JSON.stringify(map));

  const stepsRaw = localStorage.getItem(LOCAL_STORAGE_STEPS_KEY);
  const stepsMap: Record<string, StepDocument[]> = stepsRaw ? JSON.parse(stepsRaw) : {};
  stepsMap[demoId] = [];
  localStorage.setItem(LOCAL_STORAGE_STEPS_KEY, JSON.stringify(stepsMap));

  notifyLocalChange();
  return newDemo;
}

/**
 * Update demo metadata
 */
export async function updateDemo(demoId: string, updates: Partial<DemoDocument>): Promise<void> {
  if (typeof updates.slug === 'string' && updates.slug.length > 0) {
    const slugCheck = validateSlug(updates.slug, demoId);
    if (!slugCheck.valid) {
      throw new Error(slugCheck.reason || 'Invalid slug');
    }
    // Ensure uniqueness against Firestore when available
    updates.slug = await ensureUniqueSlug(updates.slug, demoId);
  }

  // Strip undefined values — Firestore rejects them with "Unsupported field value: undefined"
  const stripUndefined = <T extends object>(obj: T): T => {
    const result: any = {};
    for (const [k, v] of Object.entries(obj)) {
      if (v !== undefined) {
        result[k] = v !== null && typeof v === 'object' && !Array.isArray(v) ? stripUndefined(v) : v;
      }
    }
    return result as T;
  };
  const cleanUpdates = stripUndefined({ ...updates, updatedAt: Date.now() });

  // If a published guide's catalog-facing fields change, refresh Edge catalog via Cloud Function
  const catalogFields = ['title', 'description', 'coverImageUrl', 'isFeatured', 'tags', 'slug'] as const;
  const touchesCatalog = catalogFields.some((k) => cleanUpdates[k] !== undefined);

  if (db && isFirebaseConfigured()) {
    try {
      const setDocPromise = setDoc(doc(db, 'demos', demoId), cleanUpdates, { merge: true });
      const timeoutPromise = new Promise<'timeout'>((resolve) => setTimeout(() => resolve('timeout'), 10000));
      const res = await Promise.race([setDocPromise, timeoutPromise]);
      if (res === 'timeout') {
        console.warn('Firestore updateDemo timed out after 10s. Changes are saved locally.');
      }
    } catch (e) {
      console.warn('Firestore setDoc failed, saving locally:', e);
    }
  }

  const raw = localStorage.getItem(LOCAL_STORAGE_DEMOS_KEY);
  const map: Record<string, DemoDocument> = raw ? JSON.parse(raw) : {};
  map[demoId] = { ...(map[demoId] || { id: demoId, title: 'Walkthrough', stepOrder: [], isPublished: false }), ...cleanUpdates };
  localStorage.setItem(LOCAL_STORAGE_DEMOS_KEY, JSON.stringify(map));
  notifyLocalChange();

  if (touchesCatalog && map[demoId]?.isPublished && isFirebaseConfigured()) {
    try {
      // Localhost → prod must not rewrite the live catalog/listing as a side-effect of Save.
      assertEdgeWriteAllowed('catalog');
      await callPublishTourManifest(demoId, { demoId } as TourManifest, {}, true);
    } catch (e) {
      console.warn('Published catalog sync skipped/failed:', e);
    }
  }
}

/**
 * Delete a demo and all its steps
 */
export async function deleteDemo(demoId: string): Promise<void> {
  // Block before any tombstone — localhost must not wipe live R2/Firestore without opt-in.
  assertEdgeWriteAllowed('delete');

  // Tombstone immediately so onSnapshot + mergeLocalDemos cannot re-upload a local
  // copy while deleteTourAssets is still in flight (classic localhost resurrection race).
  markDemoDeleted(demoId);

  // Invoke Cloud Function while the Firestore demo doc still exists.
  // deleteTourAssets asserts ownership, wipes R2 + Storage + Firestore + catalog.
  // Fail closed: clear tombstone and keep local state if Edge wipe did not confirm.
  if (isFirebaseConfigured()) {
    let cloudFunctionSucceeded = false;
    try {
      const res = await callDeleteTourAssets(demoId);
      if (res && res.success) {
        cloudFunctionSucceeded = true;
      }
    } catch (e) {
      console.warn('callDeleteTourAssets error:', e);
    }

    if (!cloudFunctionSucceeded) {
      clearDemoDeletedTombstone(demoId);
      throw new Error(
        'Failed to delete guide from Edge CDN. The guide was kept in Studio so you can retry without leaving public orphans.'
      );
    }
  } else if (db) {
    // Local/dev without Cloud Functions — client-side Firestore cleanup only
    try {
      const stepsSnapshot = await getDocs(collection(db, 'demos', demoId, 'steps'));
      if (!stepsSnapshot.empty) {
        const batch = writeBatch(db);
        stepsSnapshot.docs.forEach((docSnap) => batch.delete(docSnap.ref));
        await batch.commit();
      }
    } catch (e) {
      console.warn('Client-side step subcollection delete notice:', e);
    }
    try {
      const snapsSnapshot = await getDocs(collection(db, 'demos', demoId, 'snapshots'));
      if (!snapsSnapshot.empty) {
        const batch = writeBatch(db);
        snapsSnapshot.docs.forEach((docSnap) => batch.delete(docSnap.ref));
        await batch.commit();
      }
    } catch (e) {
      console.warn('Client-side snapshots subcollection delete notice:', e);
    }
    try {
      await deleteDoc(doc(db, 'demos', demoId));
    } catch (e) {}
    deleteDemoFromFirebaseStorage(demoId).catch(console.warn);
  }

  // Purge IndexedDB drafts & snapshots
  try {
    await Promise.allSettled([
      deleteIdbDraft(demoId),
      deleteIdbSnapshotsForDemo(demoId)
    ]);
  } catch (e) {
    console.warn('IndexedDB purge notice:', e);
  }

  // 5. Purge local storage caches (including compiled manifests)
  const raw = localStorage.getItem(LOCAL_STORAGE_DEMOS_KEY);
  const map: Record<string, DemoDocument> = raw ? JSON.parse(raw) : {};
  const deletedSlug = map[demoId]?.slug;
  try {
    localStorage.removeItem(`manifest_${demoId}`);
    if (deletedSlug) localStorage.removeItem(`manifest_${deletedSlug}`);
  } catch {}
  delete map[demoId];
  localStorage.setItem(LOCAL_STORAGE_DEMOS_KEY, JSON.stringify(map));

  const stepsRaw = localStorage.getItem(LOCAL_STORAGE_STEPS_KEY);
  const stepsMap: Record<string, StepDocument[]> = stepsRaw ? JSON.parse(stepsRaw) : {};
  delete stepsMap[demoId];
  localStorage.setItem(LOCAL_STORAGE_STEPS_KEY, JSON.stringify(stepsMap));

  try {
    const cachedActive = localStorage.getItem('navigate_studio_active_demo_cache');
    if (cachedActive) {
      const parsed = JSON.parse(cachedActive);
      if (parsed?.id === demoId) {
        localStorage.removeItem('navigate_studio_active_demo_cache');
      }
    }
  } catch (e) {}

  try {
    const cachedDemos = localStorage.getItem('navigate_studio_demos_cache');
    if (cachedDemos) {
      const list: any[] = JSON.parse(cachedDemos);
      const filtered = list.filter((item) => item?.id !== demoId);
      localStorage.setItem('navigate_studio_demos_cache', JSON.stringify(filtered));
    }
  } catch (e) {}

  notifyLocalChange();
}

/**
 * Duplicate a demo — preserves all fields including tags, theme, privacy rules,
 * displayMode, and remaps intra-guide jumpToStep action IDs to the new step IDs.
 */
export async function duplicateDemo(demoId: string): Promise<DemoDocument> {
  const original = await getDemo(demoId);
  if (!original) throw new Error('Demo not found');

  const steps = await getSteps(demoId);
  const newDemo = await createDemo(
    `${original.title} (Copy)`,
    original.description,
    original.authorId,
    original.authorEmail
  );

  // Build a lookup map of old step IDs -> new step IDs for action remapping
  const stepIdMap: Record<string, string> = {};
  const newStepIds: string[] = [];

  for (const step of steps) {
    const newStepId = `step_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 6)}`;
    stepIdMap[step.id] = newStepId;
    newStepIds.push(newStepId);
  }

  // Clone each step, remap jumpToStep action targets, and save
  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    const newStepId = newStepIds[i];

    const snapshot = await getDOMSnapshot(step.snapshotUrl, demoId, step.id);
    let snapshotUrl = step.snapshotUrl;
    if (snapshot) {
      snapshotUrl = await saveDOMSnapshot(newDemo.id, newStepId, snapshot);
    }

    // Remap any jumpToStep actions from old IDs to new IDs
    const remappedActions = step.actions?.map((action) => ({
      ...action,
      targetStepId:
        action.actionType === 'jumpToStep' && action.targetStepId && stepIdMap[action.targetStepId]
          ? stepIdMap[action.targetStepId]
          : action.targetStepId
    }));

    await saveStep(newDemo.id, {
      ...step,
      id: newStepId,
      stepNumber: i + 1,
      snapshotUrl,
      actions: remappedActions
    });
  }

  // Carry over all demo-level fields from the original (not just defaultStepSettings)
  const updates: Partial<DemoDocument> = {
    stepOrder: newStepIds,
    tags: original.tags ? [...original.tags] : ['Draft'],
    theme: original.theme ? JSON.parse(JSON.stringify(original.theme)) : undefined,
    coverImageUrl: original.coverImageUrl,
    displayMode: original.displayMode,
    showStepProgress: original.showStepProgress,
    allowStepJumping: original.allowStepJumping,
    globalDomModifications: original.globalDomModifications
      ? JSON.parse(JSON.stringify(original.globalDomModifications))
      : undefined
  };
  if (original.defaultStepSettings) {
    updates.defaultStepSettings = JSON.parse(JSON.stringify(original.defaultStepSettings));
  }
  await updateDemo(newDemo.id, updates);

  return { ...newDemo, ...updates };
}

/**
 * Get all steps for a demo
 */
/**
 * Order steps by demo.stepOrder, then append any orphans so publish/UI never silently drop steps.
 */
function orderStepsWithOrphans(steps: StepDocument[], stepOrder?: string[]): StepDocument[] {
  if (!steps.length) return [];
  if (!stepOrder || stepOrder.length === 0) {
    return [...steps]
      .sort((a, b) => (a.stepNumber || 0) - (b.stepNumber || 0))
      .map((s, idx) => ({ ...s, stepNumber: idx + 1 }));
  }

  const stepMap = new Map(steps.map((s) => [s.id, s]));
  const ordered: StepDocument[] = [];
  const seen = new Set<string>();

  for (const id of stepOrder) {
    const step = stepMap.get(id);
    if (step && !seen.has(id)) {
      ordered.push(step);
      seen.add(id);
    }
  }
  for (const step of steps) {
    if (!seen.has(step.id)) {
      ordered.push(step);
      seen.add(step.id);
    }
  }
  return ordered.map((s, idx) => ({ ...s, stepNumber: idx + 1 }));
}

/**
 * Upgrade step *content* only for IDs already present. Never insert new IDs —
 * that resurrected cloud-deleted steps from stale localhost caches.
 */
function mergeStepContentOnly(
  base: Map<string, StepDocument>,
  extras: StepDocument[]
): void {
  for (const s of extras) {
    if (!base.has(s.id)) continue;
    const existing = base.get(s.id)!;
    if ((s.updatedAt || 0) >= (existing.updatedAt || 0)) {
      base.set(s.id, s);
    }
  }
}

export async function getSteps(demoId: string): Promise<StepDocument[]> {
  let firestoreSteps: StepDocument[] = [];
  let firestoreReadOk = false;
  if (db && isFirebaseConfigured()) {
    try {
      const snapshot = await getDocs(collection(db, 'demos', demoId, 'steps'));
      firestoreSteps = snapshot.docs.map((d) => ({ id: d.id, ...d.data() } as StepDocument));
      firestoreReadOk = true;
    } catch (e) {
      console.warn('Firestore getSteps failed:', e);
    }
  }

  let localSteps: StepDocument[] = [];
  try {
    const stepsRaw = localStorage.getItem(LOCAL_STORAGE_STEPS_KEY);
    if (stepsRaw) {
      const stepsMap: Record<string, StepDocument[]> = JSON.parse(stepsRaw);
      if (stepsMap[demoId]?.length) localSteps = stepsMap[demoId];
    }
  } catch {}

  let idbSteps: StepDocument[] = [];
  let idbDemoUpdatedAt = 0;
  try {
    const idbDraft = await getIdbDraft(demoId);
    if (idbDraft?.steps?.length) idbSteps = idbDraft.steps;
    if (idbDraft?.demo?.updatedAt) idbDemoUpdatedAt = idbDraft.demo.updatedAt;
  } catch {}

  // Resolve which draft is freshest so a timed-out Firestore write cannot shadow local deletes/adds.
  let localDemoUpdatedAt = 0;
  let firestoreDemoUpdatedAt = 0;
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_DEMOS_KEY);
    if (raw) {
      const map: Record<string, DemoDocument> = JSON.parse(raw);
      localDemoUpdatedAt = map[demoId]?.updatedAt || 0;
    }
  } catch {}
  if (db && isFirebaseConfigured()) {
    try {
      const snap = await getDoc(doc(db, 'demos', demoId));
      if (snap.exists()) firestoreDemoUpdatedAt = (snap.data() as DemoDocument).updatedAt || 0;
    } catch {}
  }

  const localDraftUpdatedAt = Math.max(localDemoUpdatedAt, idbDemoUpdatedAt);
  let steps: StepDocument[] = [];

  if (firestoreReadOk) {
    const firestoreById = new Map(firestoreSteps.map((s) => [s.id, s]));
    const preferredLocal = localSteps.length > 0 ? localSteps : idbSteps;
    const localIsAuthoritative =
      localDraftUpdatedAt > 0 &&
      localDraftUpdatedAt > firestoreDemoUpdatedAt &&
      preferredLocal.length > 0;

    if (localIsAuthoritative) {
      // Newer local draft usually wins (localhost adds/deletes that timed out on Firestore).
      // Exception: inflated mirror updatedAt + leftover step docs whose own updatedAt is still
      // older than the cloud demo → those IDs were deleted on prod; drop them.
      const cloudIds = new Set(firestoreById.keys());
      const localOnly = preferredLocal.filter((s) => !cloudIds.has(s.id));
      const localOnlyAreStaleCloudDeletes =
        firestoreSteps.length > 0 &&
        localOnly.length > 0 &&
        localOnly.every((s) => (s.updatedAt || 0) < firestoreDemoUpdatedAt);

      if (localOnlyAreStaleCloudDeletes) {
        const merged = new Map(firestoreById);
        mergeStepContentOnly(merged, localSteps);
        mergeStepContentOnly(merged, idbSteps);
        steps = Array.from(merged.values());
      } else {
        steps = preferredLocal;
      }
    } else {
      // Cloud membership wins — local/IDB may only refresh content for surviving IDs.
      // Previously we unioned local-only IDs and resurrected deleted steps (e.g. 38 on localhost).
      const merged = new Map(firestoreById);
      mergeStepContentOnly(merged, localSteps);
      mergeStepContentOnly(merged, idbSteps);
      steps = Array.from(merged.values());
    }
  } else if (localSteps.length > 0) {
    steps = localSteps;
  } else {
    steps = idbSteps;
  }

  if (steps.length === 0) return [];

  try {
    const demo = await getDemo(demoId);
    // When cloud is fresher, prefer Firestore stepOrder so local orphan IDs cannot append.
    let stepOrder = demo?.stepOrder;
    if (firestoreReadOk && firestoreDemoUpdatedAt >= localDraftUpdatedAt && db) {
      try {
        const snap = await getDoc(doc(db, 'demos', demoId));
        if (snap.exists()) {
          const cloudOrder = (snap.data() as DemoDocument).stepOrder;
          if (cloudOrder?.length) stepOrder = cloudOrder;
        }
      } catch {}
    }
    return orderStepsWithOrphans(steps, stepOrder);
  } catch {
    return orderStepsWithOrphans(steps);
  }
}

/**
 * Save or update a step
 */
export async function saveStep(demoId: string, step: StepDocument): Promise<void> {
  // Strip undefined values using JSON stringify to prevent Firestore serialization errors
  const cleanStep = JSON.parse(JSON.stringify({
    ...step,
    updatedAt: Date.now()
  }));

  if (db && isFirebaseConfigured()) {
    try {
      const setDocPromise = setDoc(doc(db, 'demos', demoId, 'steps', step.id), cleanStep);
      const timeoutPromise = new Promise<'timeout'>((resolve) => setTimeout(() => resolve('timeout'), 10000));
      const res = await Promise.race([setDocPromise, timeoutPromise]);
      if (res === 'timeout') {
        console.warn('Firestore saveStep timed out after 10s. Changes are saved locally.');
      }
    } catch (e) {
      console.warn('Firestore saveStep failed:', e);
    }
  }

  const stepsRaw = localStorage.getItem(LOCAL_STORAGE_STEPS_KEY);
  const stepsMap: Record<string, StepDocument[]> = stepsRaw ? JSON.parse(stepsRaw) : {};
  const currentList = stepsMap[demoId] || [];
  const existingIdx = currentList.findIndex((s) => s.id === step.id);

  if (existingIdx >= 0) {
    currentList[existingIdx] = cleanStep;
  } else {
    currentList.push(cleanStep);
  }

  stepsMap[demoId] = currentList;
  localStorage.setItem(LOCAL_STORAGE_STEPS_KEY, JSON.stringify(stepsMap));

  // Sync stepOrder
  const demosRaw = localStorage.getItem(LOCAL_STORAGE_DEMOS_KEY);
  const demosMap: Record<string, DemoDocument> = demosRaw ? JSON.parse(demosRaw) : {};
  if (demosMap[demoId]) {
    if (!Array.isArray(demosMap[demoId].stepOrder)) {
      demosMap[demoId].stepOrder = [];
    }
    if (!demosMap[demoId].stepOrder.includes(step.id)) {
      demosMap[demoId].stepOrder.push(step.id);
    }
    demosMap[demoId].updatedAt = Date.now();
    localStorage.setItem(LOCAL_STORAGE_DEMOS_KEY, JSON.stringify(demosMap));
  }

  notifyLocalChange();
}

/**
 * Save Demo updates and ALL Steps in a single O(1) network request using Firestore Batched Writes
 */
export async function saveDemoAndStepsBatch(
  demoId: string,
  updates: Partial<DemoDocument>,
  steps: StepDocument[]
): Promise<void> {
  const cleanUpdates = JSON.parse(JSON.stringify({ ...updates, updatedAt: Date.now() }));

  // 1. Perform a single batched network write to Firestore
  if (db && isFirebaseConfigured()) {
    try {
      const batch = writeBatch(db);
      
      // Queue demo updates
      const demoRef = doc(db, 'demos', demoId);
      batch.set(demoRef, cleanUpdates, { merge: true });

      // Queue all active step writes
      for (const step of steps) {
        const cleanStep = JSON.parse(JSON.stringify({ ...step, updatedAt: Date.now() }));
        const stepRef = doc(db, 'demos', demoId, 'steps', step.id);
        batch.set(stepRef, cleanStep);
      }

      // Add a 12-second timeout guard around batch.commit() so transient WebChannel reconnects
      // or token renegotiations never block the save flow indefinitely
      const commitPromise = batch.commit();
      const timeoutPromise = new Promise<'timeout'>((resolve) => setTimeout(() => resolve('timeout'), 12000));
      const res = await Promise.race([commitPromise, timeoutPromise]);
      if (res === 'timeout') {
        console.warn('Firestore batch write timed out after 12s. Changes are saved locally and queued for cloud sync.');
      }
    } catch (e) {
      console.warn('Firestore saveDemoAndStepsBatch failed:', e);
    }
  }

  // 2. Mirror draft for Test Player preview (preview reader is localStorage-only).
  mirrorDraftToLocalCache(demoId, cleanUpdates, steps);
}

/**
 * Ensure Studio/Firestore drafts are readable by `?preview=true` (localStorage-only).
 * Always upserts the demo row — Firestore-loaded guides may never have been cached locally.
 */
export function mirrorDraftToLocalCache(
  demoId: string,
  demoUpdates: Partial<DemoDocument>,
  steps: StepDocument[]
): void {
  const demoRaw = localStorage.getItem(LOCAL_STORAGE_DEMOS_KEY);
  const demoMap: Record<string, DemoDocument> = demoRaw ? JSON.parse(demoRaw) : {};
  const existingLocal = demoMap[demoId];
  const now = Date.now();

  // Never invent a newer updatedAt on load-time mirrors — that made stale localhost
  // drafts look "fresher" than Firestore and permanently won getSteps/getDemo.
  const resolvedUpdatedAt =
    typeof demoUpdates.updatedAt === 'number'
      ? demoUpdates.updatedAt
      : typeof existingLocal?.updatedAt === 'number'
        ? existingLocal.updatedAt
        : now;

  const defaults: DemoDocument = {
    id: demoId,
    title: 'Walkthrough',
    description: '',
    authorId: 'creator',
    createdAt: now,
    updatedAt: resolvedUpdatedAt,
    stepOrder: steps.map((s) => s.id),
    isPublished: false
  };
  demoMap[demoId] = {
    ...defaults,
    ...(existingLocal || {}),
    ...demoUpdates,
    id: demoId,
    stepOrder: demoUpdates.stepOrder || steps.map((s) => s.id),
    updatedAt: resolvedUpdatedAt
  };
  localStorage.setItem(LOCAL_STORAGE_DEMOS_KEY, JSON.stringify(demoMap));

  const stepsRaw = localStorage.getItem(LOCAL_STORAGE_STEPS_KEY);
  const stepsMap: Record<string, StepDocument[]> = stepsRaw ? JSON.parse(stepsRaw) : {};
  // Replace the full step list (prune deleted IDs) — preserve each step's own updatedAt.
  stepsMap[demoId] = steps.map((step) =>
    JSON.parse(JSON.stringify({ ...step, updatedAt: step.updatedAt || resolvedUpdatedAt }))
  );
  localStorage.setItem(LOCAL_STORAGE_STEPS_KEY, JSON.stringify(stepsMap));

  notifyLocalChange();

  // Keep IDB draft membership in sync so getIdbDraft cannot reintroduce pruned steps.
  void saveIdbDraft(demoId, demoMap[demoId], stepsMap[demoId]).catch(() => {});
}

/**
 * Delete a step
 */
export async function deleteStep(demoId: string, stepId: string): Promise<void> {
  if (db && isFirebaseConfigured()) {
    try {
      const deletePromise = (async () => {
        await deleteDoc(doc(db, 'demos', demoId, 'steps', stepId));
        const demo = await getDemo(demoId);
        if (demo) {
          await setDoc(doc(db, 'demos', demoId), {
            stepOrder: (demo.stepOrder || []).filter((id) => id !== stepId),
            updatedAt: Date.now()
          }, { merge: true });
        }
      })();
      const timeoutPromise = new Promise<'timeout'>((resolve) => setTimeout(() => resolve('timeout'), 10000));
      const res = await Promise.race([deletePromise, timeoutPromise]);
      if (res === 'timeout') {
        console.warn('Firestore deleteStep timed out after 10s. Removed from local cache.');
      }
    } catch (e) {
      console.warn('Firestore deleteStep failed:', e);
    }
  }

  const stepsRaw = localStorage.getItem(LOCAL_STORAGE_STEPS_KEY);
  const stepsMap: Record<string, StepDocument[]> = stepsRaw ? JSON.parse(stepsRaw) : {};
  if (stepsMap[demoId]) {
    stepsMap[demoId] = stepsMap[demoId].filter((s) => s.id !== stepId);
    localStorage.setItem(LOCAL_STORAGE_STEPS_KEY, JSON.stringify(stepsMap));
  }

  const demosRaw = localStorage.getItem(LOCAL_STORAGE_DEMOS_KEY);
  const demosMap: Record<string, DemoDocument> = demosRaw ? JSON.parse(demosRaw) : {};
  if (demosMap[demoId]) {
    demosMap[demoId].stepOrder = (demosMap[demoId].stepOrder || []).filter((id) => id !== stepId);
    demosMap[demoId].updatedAt = Date.now();
    localStorage.setItem(LOCAL_STORAGE_DEMOS_KEY, JSON.stringify(demosMap));
  }

  notifyLocalChange();
}

/**
 * Reorder steps
 */
export async function reorderSteps(demoId: string, newStepIds: string[]): Promise<void> {
  const steps = await getSteps(demoId);
  const stepMap = new Map(steps.map((s) => [s.id, s]));

  const updatedSteps: StepDocument[] = [];
  newStepIds.forEach((id, index) => {
    const step = stepMap.get(id);
    if (step) {
      const updated = { ...step, stepNumber: index + 1, updatedAt: Date.now() };
      updatedSteps.push(updated);
    }
  });

  if (db && isFirebaseConfigured()) {
    try {
      await setDoc(doc(db, 'demos', demoId), {
        stepOrder: newStepIds,
        updatedAt: Date.now()
      }, { merge: true });
      for (const step of updatedSteps) {
        await setDoc(doc(db, 'demos', demoId, 'steps', step.id), step);
      }
      return;
    } catch (e) {
      console.warn('Firestore reorderSteps failed:', e);
    }
  }

  const stepsRaw = localStorage.getItem(LOCAL_STORAGE_STEPS_KEY);
  const stepsMap: Record<string, StepDocument[]> = stepsRaw ? JSON.parse(stepsRaw) : {};
  stepsMap[demoId] = updatedSteps;
  localStorage.setItem(LOCAL_STORAGE_STEPS_KEY, JSON.stringify(stepsMap));

  const demosRaw = localStorage.getItem(LOCAL_STORAGE_DEMOS_KEY);
  const demosMap: Record<string, DemoDocument> = demosRaw ? JSON.parse(demosRaw) : {};
  if (demosMap[demoId]) {
    demosMap[demoId].stepOrder = newStepIds;
    demosMap[demoId].updatedAt = Date.now();
    localStorage.setItem(LOCAL_STORAGE_DEMOS_KEY, JSON.stringify(demosMap));
  }

  notifyLocalChange();
}

/**
 * Store / fetch DOM Snapshots
 */
/**
 * Store / fetch DOM Snapshots
 */
export async function saveDOMSnapshot(demoId: string, stepId: string, snapshot: DOMSnapshot): Promise<string> {
  const localUrl = `local://snapshots/${demoId}/${stepId}`;
  // Extract a clean bare step ID from any URL format so Firestore path segments are never full URLs
  const cleanStepId = (() => {
    // Already a bare ID (no slashes or protocol)
    if (!stepId.includes('/') && !stepId.includes(':')) return stepId;
    // local://snapshots/{demoId}/{stepId} format
    const localMatch = stepId.match(/^local:\/\/snapshots\/[^/]+\/(.+?)(?:\.json)?$/);
    if (localMatch) return localMatch[1];
    // HTTP CDN URL — extract the last path segment without extension
    const filename = stepId.split('/').pop()?.replace(/\.json$/, '') || '';
    if (filename && filename.length > 0 && !filename.startsWith('http')) return filename;
    // Absolute last resort: sanitize the stepId into a valid ID
    return stepId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(-80);
  })();

  // 1. Always cache in high-capacity IndexedDB immediately under all canonical keys
  const { idbKeys } = extractSnapshotCandidateKeys(localUrl, demoId, stepId);
  for (const k of idbKeys) {
    await saveIdbSnapshot(k, snapshot);
  }
  if (snapshot.id) {
    await saveIdbSnapshot(snapshot.id, snapshot);
  }

  // 2–4. Cloud + Edge sync in the background only. Studio / Test Player must not await
  // Firestore, Storage, or R2 PUT (large DOMs often ERR_EMPTY_RESPONSE on the S3 API host).
  // Draft preview always uses the local:// key + IndexedDB.
  if (isFirebaseConfigured()) {
    const rawJson = JSON.stringify(snapshot);
    const isLargePayload = rawJson.length > 900 * 1024; // > 900 KB (Firestore max is 1MB)
    const cloudKeys = new Set<string>();
    if (cleanStepId) cloudKeys.add(cleanStepId);
    if (stepId && !stepId.includes('/') && !stepId.includes(':')) cloudKeys.add(stepId);
    if (snapshot.id && !snapshot.id.includes('/') && !snapshot.id.includes(':')) cloudKeys.add(snapshot.id);

    void (async () => {
      try {
        if (storage) {
          for (const k of cloudKeys) {
            uploadSnapshotToFirebaseStorage(demoId, k, snapshot).catch(() => {});
          }
        }
        if (db) {
          for (const k of cloudKeys) {
            if (!isLargePayload) {
              await setDoc(
                doc(db, 'demos', demoId, 'snapshots', k),
                { snapshot, updatedAt: Date.now() },
                { merge: true }
              );
            } else {
              await setDoc(
                doc(db, 'demos', demoId, 'snapshots', k),
                { hasFullSnapshotInStorage: true, updatedAt: Date.now() },
                { merge: true }
              );
            }
          }
        }
      } catch (e) {
        console.warn('Background cloud snapshot sync notice:', e);
      }

      try {
        const presigned = await callGetPresignedUploadUrl(demoId, cleanStepId || stepId);
        if (!presigned?.uploadUrl) return;
        const uploadRes = await fetch(presigned.uploadUrl, {
          method: 'PUT',
          headers: {
            'Content-Type': presigned.contentType || 'application/json',
            'Cache-Control':
              presigned.cacheControl || 'public, max-age=60, s-maxage=300, must-revalidate'
          },
          body: rawJson,
          signal: AbortSignal.timeout(15000)
        });
        if (uploadRes.ok) {
          await saveIdbSnapshot(presigned.publicUrl, snapshot).catch(() => {});
        }
      } catch (err) {
        console.warn('Background Edge snapshot upload notice (draft remains local):', err);
      }
    })();
  }

  return localUrl;
}

/**
 * Robustly extract all possible candidate identifiers and storage keys from any URL or ID format
 */
export function extractSnapshotCandidateKeys(
  snapshotUrl?: string,
  demoId?: string,
  stepId?: string
): { idbKeys: string[]; firestoreKeys: string[]; targetDemoId: string | null } {
  const candidateSet = new Set<string>();
  let detectedDemoId = demoId || null;

  const sanitizeString = (val?: string) => {
    if (!val || typeof val !== 'string') return;
    const trimmed = val.trim();
    if (!trimmed) return;
    candidateSet.add(trimmed);

    // 1. Strip query parameters and hash
    const withoutQuery = trimmed.split('?')[0].split('#')[0].trim();
    if (withoutQuery) candidateSet.add(withoutQuery);

    // 2. Decode URL encoding (e.g. %2F -> /)
    let decoded = withoutQuery;
    try {
      decoded = decodeURIComponent(withoutQuery);
      if (decoded) candidateSet.add(decoded);
    } catch {}

    // 3. Extract demo ID if not yet known
    if (!detectedDemoId) {
      const demoMatch = decoded.match(/(?:local:\/\/snapshots\/|drafts\/|demos\/|snap_|step_)(demo_[^/_?]+)/);
      if (demoMatch) detectedDemoId = demoMatch[1];
    }

    // 4. Extract last path segment / filename
    const lastSegment = decoded.split('/').pop() || '';
    if (lastSegment) {
      candidateSet.add(lastSegment);
      const cleanBase = lastSegment.replace(/\.json$/i, '');
      if (cleanBase) candidateSet.add(cleanBase);

      // Sibling prefix toggling: snap_ <-> step_
      if (cleanBase.startsWith('snap_')) {
        candidateSet.add(cleanBase.replace(/^snap_/, 'step_'));
      } else if (cleanBase.startsWith('step_')) {
        candidateSet.add(cleanBase.replace(/^step_/, 'snap_'));
      }
    }

    // 5. Strip local:// protocol prefix
    const withoutLocal = decoded.replace(/^local:\/\/snapshots\/[^/]+\//, '').replace(/\.json$/i, '');
    if (withoutLocal && withoutLocal !== decoded) {
      candidateSet.add(withoutLocal);
      if (withoutLocal.startsWith('snap_')) {
        candidateSet.add(withoutLocal.replace(/^snap_/, 'step_'));
      } else if (withoutLocal.startsWith('step_')) {
        candidateSet.add(withoutLocal.replace(/^step_/, 'snap_'));
      }
    }
  };

  sanitizeString(snapshotUrl);
  sanitizeString(stepId);

  // If targetDemoId is known, also add composite local:// URLs
  if (detectedDemoId) {
    const rawKeys = Array.from(candidateSet);
    for (const k of rawKeys) {
      if (k && !k.startsWith('http') && !k.startsWith('local://') && !k.includes('/')) {
        candidateSet.add(`local://snapshots/${detectedDemoId}/${k}`);
      }
    }
  }

  const allKeys = Array.from(candidateSet).filter((k): k is string => Boolean(k && k.length > 0));

  // Filter keys appropriate for Firestore doc IDs (no slashes, no protocols, <500 chars)
  const firestoreKeys = allKeys.filter(
    (k) =>
      !k.startsWith('http') &&
      !k.startsWith('local://') &&
      !k.includes('/') &&
      !k.includes('%') &&
      !k.includes('?') &&
      k.length < 500
  );

  return {
    idbKeys: allKeys,
    firestoreKeys,
    targetDemoId: detectedDemoId
  };
}

export async function getDOMSnapshot(snapshotUrl: string, demoId?: string, stepId?: string): Promise<DOMSnapshot | null> {
  if (!snapshotUrl && !stepId) {
    return null;
  }

  const { idbKeys, firestoreKeys, targetDemoId } = extractSnapshotCandidateKeys(
    snapshotUrl,
    demoId,
    stepId
  );

  // 1. Check high-capacity IndexedDB store across ALL candidate keys in a single transaction (<2ms)
  const idbSnap = await getIdbSnapshotAny(idbKeys);
  if (idbSnap) return idbSnap;

  // 1b. Narrow fuzzy match — require stepId. Matching on demoId alone returned the first
  // stored HTML for the guide (classic "new step shows step 1 screen" bug).
  if (targetDemoId && stepId) {
    const demoSnaps = await getAllIdbSnapshotsForDemo(targetDemoId);
    const stepNeedle = stepId.replace(/\.json$/i, '');
    const exactEntry = Object.entries(demoSnaps).find(([key]) => {
      const k = key.replace(/\.json$/i, '');
      return (
        k === stepNeedle ||
        k.endsWith(`/${stepNeedle}`) ||
        k === `local://snapshots/${targetDemoId}/${stepNeedle}`
      );
    });
    if (exactEntry) {
      for (const k of idbKeys) {
        saveIdbSnapshot(k, exactEntry[1]).catch(() => {});
      }
      return exactEntry[1];
    }
  }

  // 2. Fetch from Firestore subcollection /demos/{demoId}/snapshots/{key}
  // ZERO CORS, instant cross-device and Incognito rehydration!
  if (db && isFirebaseConfigured() && targetDemoId) {
    for (const key of firestoreKeys) {
      try {
        const snapDoc = await getDoc(doc(db, 'demos', targetDemoId, 'snapshots', key));
        if (snapDoc.exists()) {
          const data = snapDoc.data();
          if (data?.snapshot) {
            const snap = data.snapshot as DOMSnapshot;
            // Cache across all candidate keys in local IndexedDB for fast subsequent renders
            for (const c of idbKeys) {
              saveIdbSnapshot(c, snap).catch(() => {});
            }
            return snap;
          }
        }
      } catch (e) {
        console.warn('Firestore snapshot getDoc notice:', e);
      }
    }
  }

  // 3. Fetch from Edge CDN / R2 if HTTP URL (for published guides)
  const effectiveUrl = snapshotUrl || '';
  if (effectiveUrl.startsWith('http') && !effectiveUrl.includes('firebasestorage.googleapis.com')) {
    try {
      const res = await fetch(effectiveUrl);
      if (res.ok) {
        const snap = (await res.json()) as DOMSnapshot;
        for (const c of idbKeys) {
          saveIdbSnapshot(c, snap).catch(() => {});
        }
        return snap;
      }
    } catch {
      // Network fallback
    }
  }

  // 4. Check legacy localStorage fallback
  const snapshotsRaw = localStorage.getItem(LOCAL_STORAGE_SNAPSHOTS_KEY);
  if (snapshotsRaw) {
    try {
      const snapshotsMap: Record<string, DOMSnapshot> = JSON.parse(snapshotsRaw);
      for (const candidate of idbKeys) {
        if (snapshotsMap[candidate]) {
          return snapshotsMap[candidate];
        }
      }
    } catch {}
  }

  // 5. Controlled fallback to Firebase Storage helper (with 404 cache)
  if (targetDemoId) {
    for (const sKey of firestoreKeys) {
      try {
        const storageSnap = await downloadSnapshotFromFirebaseStorage(targetDemoId, sKey);
        if (storageSnap) {
          for (const c of idbKeys) {
            saveIdbSnapshot(c, storageSnap).catch(() => {});
          }
          return storageSnap as DOMSnapshot;
        }
      } catch (e) {
        console.warn('Firebase Storage draft snapshot fetch notice:', e);
      }
    }
  }

  return null;
}

/**
 * Fallback: Client-side push notification to IndexNow API (Bing, Yandex, etc.)
 */
async function notifyIndexNowClient(urlList: string[]): Promise<void> {
  try {
    const payload = {
      host: APP_INDEXNOW_CONFIG.host,
      key: APP_INDEXNOW_CONFIG.key,
      keyLocation: APP_INDEXNOW_CONFIG.keyLocation,
      urlList
    };
    await fetch('https://api.indexnow.org/indexnow', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify(payload)
    });
  } catch (err) {
    console.warn('IndexNow client dispatch notice:', err);
  }
}

/**
 * Upload one snapshot to R2 via Cloud Function presigned PUT (ADR-002).
 * Retries transient TLS / connection resets common on large DOM JSON bodies.
 */
async function uploadSnapshotViaPresign(
  demoId: string,
  stepId: string,
  snapshot: DOMSnapshot,
  attempts = 3
): Promise<boolean> {
  const body = JSON.stringify(snapshot);
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const presigned = await callGetPresignedUploadUrl(demoId, stepId);
    if (!presigned?.uploadUrl) return false;
    try {
      const uploadRes = await fetch(presigned.uploadUrl, {
        method: 'PUT',
        headers: {
          'Content-Type': presigned.contentType || 'application/json',
          'Cache-Control':
            presigned.cacheControl || 'public, max-age=60, s-maxage=300, must-revalidate'
        },
        body
      });
      if (uploadRes.ok) {
        await saveIdbSnapshot(presigned.publicUrl, snapshot).catch(() => {});
        return true;
      }
    } catch (err) {
      console.warn(`Presigned snapshot upload attempt ${attempt}/${attempts} failed:`, err);
    }
    if (attempt < attempts) {
      await new Promise((r) => setTimeout(r, 400 * attempt));
    }
  }
  return false;
}

/**
 * Bounded parallelism for publish snapshot uploads.
 * Keys on R2 are per-stepId (`demos/{demoId}/snapshots/{stepId}.json`), so upload
 * completion order must NOT affect manifest step sequence (that stays orderedSteps).
 * Concurrency is capped conservatively to avoid CF/R2 rate flaps — correctness > speed.
 */
const PUBLISH_UPLOAD_CONCURRENCY = 3;

/**
 * Run async work over `items` with a fixed pool. Results are stored by input index
 * so output order always matches input order regardless of completion order.
 * Each item is isolated: a thrown worker error becomes a rejected Promise for that
 * slot only after the pool drains via Promise.allSettled semantics inside — callers
 * should still wrap their own typed error results for fail-closed publish.
 */
async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  if (items.length === 0) return [];
  const results: R[] = new Array(items.length);
  let nextIndex = 0;
  const runWorker = async () => {
    while (true) {
      // Claim index synchronously (JS is single-threaded between awaits).
      const index = nextIndex;
      nextIndex += 1;
      if (index >= items.length) return;
      results[index] = await worker(items[index], index);
    }
  };
  const poolSize = Math.min(Math.max(1, concurrency), items.length);
  await Promise.all(Array.from({ length: poolSize }, () => runWorker()));
  // Integrity: every slot must be filled (worker must not throw past this helper).
  for (let i = 0; i < results.length; i++) {
    if (results[i] === undefined) {
      throw new Error(
        `Publish integrity error: snapshot worker left a hole at step index ${i + 1}. Retry publish.`
      );
    }
  }
  return results;
}

/**
 * Publish Tour Manifest to R2 (Zero-Database Public Pipeline)
 */
export async function publishDemo(
  demoId: string,
  onProgress?: (percent: number, message: string) => void
): Promise<{ manifestUrl: string; manifest: TourManifest }> {
  assertEdgeWriteAllowed('publish');

  onProgress?.(10, 'Loading walkthrough configuration and steps...');
  const demo = await getDemo(demoId);
  if (!demo) throw new Error('Demo not found');

  if (demo.slug) {
    const slugCheck = validateSlug(demo.slug, demoId);
    if (!slugCheck.valid) {
      throw new Error(slugCheck.reason || 'Invalid slug. Fix Guide Settings before publishing.');
    }
  }

  const steps = await getSteps(demoId);
  if (steps.length === 0) throw new Error('Cannot publish demo without steps');

  onProgress?.(25, 'Ordering steps and verifying navigation flows...');
  // getSteps already merges local+cloud and appends stepOrder orphans.
  // Freeze that sequence BEFORE any parallel I/O — upload concurrency must not reorder it.
  const orderedSteps = orderStepsWithOrphans(steps, demo.stepOrder);

  if (orderedSteps.length === 0) {
    throw new Error('Cannot publish demo without steps');
  }

  // Fail closed on broken branch targets (deleted / unknown step IDs)
  const publishedStepIds = new Set(orderedSteps.map((s) => s.id));
  const brokenJumps: string[] = [];
  for (const step of orderedSteps) {
    for (const action of step.actions || []) {
      if (action.actionType === 'jumpToStep' && action.targetStepId) {
        if (!publishedStepIds.has(action.targetStepId)) {
          brokenJumps.push(
            `"${step.title || step.id}" → missing target "${action.targetStepId}"`
          );
        }
      }
    }
  }
  if (brokenJumps.length > 0) {
    throw new Error(
      `Publish blocked: jump-to-step actions point at missing steps. Fix or remove: ${brokenJumps.slice(0, 3).join('; ')}${brokenJumps.length > 3 ? '…' : ''}`
    );
  }

  const stepManifests: StepManifest[] = orderedSteps.map((step, idx) => ({
    stepId: step.id,
    stepIndex: idx,
    title: step.title,
    description: step.description,
    targetSelector: step.targetSelector,
    targetCoordinates: step.targetCoordinates,
    placement: step.placement,
    triggerType: step.triggerType,
    stepType: step.stepType,
    showBeacon: step.showBeacon,
    showSpotlight: step.showSpotlight,
    focusBackdrop: step.focusBackdrop,
    targetHighlight: step.targetHighlight,
    beaconConfig: step.beaconConfig,
    buttonText: step.buttonText,
    buttonLayout: step.buttonLayout,
    showBackButton: step.showBackButton,
    backButtonText: step.backButtonText,
    textAlign: step.textAlign,
    titleSize: step.titleSize,
    descriptionSize: step.descriptionSize,
    actions: step.actions,
    inputAction: step.inputAction,
    domModifications: step.domModifications,
    autoAdvanceSeconds: step.autoAdvanceSeconds,
    audioUrl: step.audioUrl,
    themeColor: step.themeColor,
    cardStyle: step.cardStyle,
    snapshotUrl: step.snapshotUrl
  }));

  // Freeze sequence for the Edge rewrite: stepIndex must match viewer order 0..N-1
  for (let i = 0; i < stepManifests.length; i++) {
    if (stepManifests[i].stepIndex !== i || stepManifests[i].stepId !== orderedSteps[i].id) {
      throw new Error('Publish integrity error: step sequence drifted before upload. Retry publish.');
    }
  }

  // Keep published stepOrder aligned with manifest so Edge catalog stepCount stays accurate
  const publishedStepOrder = orderedSteps.map((s) => s.id);

  const manifest: TourManifest = {
    version: '1.0.0',
    demoId: demo.id,
    slug: demo.slug,
    title: demo.title,
    description: demo.description,
    coverImageUrl: demo.coverImageUrl,
    isFeatured: demo.isFeatured,
    totalSteps: stepManifests.length,
    theme: demo.theme,
    displayMode: demo.displayMode || 'standard',
    showStepProgress: demo.showStepProgress ?? true,
    allowStepJumping: demo.allowStepJumping ?? true,
    globalDomModifications: demo.globalDomModifications,
    defaultStepSettings: demo.defaultStepSettings,
    publishedAt: new Date().toISOString(),
    steps: stepManifests
  };

  // Collect snapshots from IDB/local first. Do NOT ship every DOM blob through the callable —
  // large multi-step guides exceed Cloud Functions request limits and surface as bogus CORS errors.
  // Parallel uploads are keyed by stepId; R2 object paths are independent of completion order.
  const MAX_CALLABLE_SNAPSHOT_BYTES = 3.5 * 1024 * 1024;
  const snapshotsForCallable: Record<string, DOMSnapshot> = {};
  let callableBytes = 0;
  let uploadedViaPresign = 0;
  let missingSnapshots = 0;
  let completedPacks = 0;
  const totalSteps = orderedSteps.length;

  onProgress?.(
    30,
    `Uploading screen snapshots (up to ${PUBLISH_UPLOAD_CONCURRENCY} at a time; order preserved in manifest)...`
  );

  type PackResult =
    | { kind: 'missing'; stepId: string }
    | { kind: 'presign'; stepId: string }
    | { kind: 'callable'; stepId: string; snap: DOMSnapshot; size: number }
    | { kind: 'failed'; stepId: string; title: string; message: string };

  const packResults = await mapWithConcurrency(
    orderedSteps,
    PUBLISH_UPLOAD_CONCURRENCY,
    async (step): Promise<PackResult> => {
      try {
        onProgress?.(
          30 + Math.round((completedPacks / Math.max(totalSteps, 1)) * 30),
          `Loading snapshot for "${step.title || step.id}"...`
        );
        const snap = await getDOMSnapshot(step.snapshotUrl, demoId, step.id);
        if (!snap) {
          completedPacks += 1;
          return { kind: 'missing', stepId: step.id };
        }

        onProgress?.(
          30 + Math.round((completedPacks / Math.max(totalSteps, 1)) * 30),
          `Uploading "${step.title || step.id}" to Edge (${completedPacks + 1}/${totalSteps})...`
        );
        // Prefer Edge upload via short-lived presigned PUT (ADR-002). Retries absorb transient TLS resets.
        const edged = await uploadSnapshotViaPresign(demoId, step.id, snap);
        completedPacks += 1;
        onProgress?.(
          30 + Math.round((completedPacks / Math.max(totalSteps, 1)) * 30),
          edged
            ? `Edge upload complete ${completedPacks} of ${totalSteps}...`
            : `Edge upload deferred ${completedPacks} of ${totalSteps} (callable fallback)...`
        );
        if (edged) return { kind: 'presign', stepId: step.id };

        const size = JSON.stringify(snap).length;
        return { kind: 'callable', stepId: step.id, snap, size };
      } catch (err: any) {
        completedPacks += 1;
        onProgress?.(
          30 + Math.round((completedPacks / Math.max(totalSteps, 1)) * 30),
          `Snapshot issue (${completedPacks} of ${totalSteps})...`
        );
        return {
          kind: 'failed',
          stepId: step.id,
          title: step.title || step.id,
          message: err?.message || String(err)
        };
      }
    }
  );

  if (packResults.length !== orderedSteps.length) {
    throw new Error(
      'Publish integrity error: snapshot pack result count does not match step count. Retry publish.'
    );
  }

  // Merge outcomes in manifest order (index 0..N-1). Callable budget is applied in sequence
  // so earlier steps keep priority if we must fall back to the callable payload.
  const accountedStepIds = new Set<string>();
  for (let i = 0; i < packResults.length; i++) {
    const result = packResults[i];
    const expectedStep = orderedSteps[i];
    if (!result || result.stepId !== expectedStep.id) {
      throw new Error(
        `Publish integrity error: pack result at index ${i} does not match step "${expectedStep.title || expectedStep.id}". Retry publish.`
      );
    }
    accountedStepIds.add(result.stepId);

    switch (result.kind) {
      case 'missing':
        missingSnapshots += 1;
        break;
      case 'presign':
        uploadedViaPresign += 1;
        break;
      case 'callable': {
        if (callableBytes + result.size <= MAX_CALLABLE_SNAPSHOT_BYTES) {
          snapshotsForCallable[result.stepId] = result.snap;
          callableBytes += result.size;
        } else {
          throw new Error(
            `Publish blocked: could not upload snapshot for step "${expectedStep.title || expectedStep.id}" to R2, and the remaining payload is too large for a single publish request. Check your connection and try again.`
          );
        }
        break;
      }
      case 'failed':
        throw new Error(
          `Publish blocked: failed while packaging step "${result.title}". ${result.message}`
        );
      default: {
        const _exhaustive: never = result;
        void _exhaustive;
        break;
      }
    }
  }

  if (accountedStepIds.size !== orderedSteps.length) {
    throw new Error(
      'Publish integrity error: not every step received a snapshot outcome. Retry publish.'
    );
  }

  // Fail closed: any missing snapshot would become a live R2 404 after CF URL rewrite.
  if (missingSnapshots > 0) {
    const missingTitles = packResults
      .map((result, i) => (result.kind === 'missing' ? orderedSteps[i].title || orderedSteps[i].id : null))
      .filter((t): t is string => Boolean(t));
    throw new Error(
      `Publish blocked: ${missingSnapshots} step(s) have no DOM snapshot (${missingTitles.slice(0, 4).join(', ')}${missingTitles.length > 4 ? '…' : ''}). Open each step in Studio once so the screen loads, then publish again.`
    );
  }

  // Every non-missing step must be on Edge (presign) or in the callable payload.
  for (let i = 0; i < packResults.length; i++) {
    const result = packResults[i];
    if (result.kind === 'presign') continue;
    if (result.kind === 'callable' && snapshotsForCallable[result.stepId]) continue;
    const step = orderedSteps[i];
    throw new Error(
      `Publish blocked: step "${step.title || step.id}" has no secured snapshot on Edge. Retry publish.`
    );
  }

  let manifestUrl = '';

  onProgress?.(
    65,
    uploadedViaPresign > 0
      ? `Deploying manifest (${uploadedViaPresign} snapshots already on Edge)...`
      : 'Deploying manifest and Edge catalog via Cloud Function...'
  );
  // Snapshots already on R2 (presign) need not be re-sent; function rewrites public URLs + catalog.
  let fnRes;
  try {
    fnRes = await callPublishTourManifest(demoId, manifest, snapshotsForCallable);
  } catch (err: any) {
    const msg = err?.message || String(err);
    throw new Error(
      `Publish failed: ${msg}. If the console mentions CORS with no Access-Control header, the function likely timed out or rejected a large payload. Retry after snapshots finish uploading.`
    );
  }
  if (fnRes && fnRes.manifestUrl) {
    manifestUrl = fnRes.manifestUrl;
  } else {
    throw new Error(
      'Publish failed: Cloud Function did not return a manifest URL. Check that you are signed in as a creator and Functions + R2 secrets are configured.'
    );
  }

  // Manifest may already be live while catalog sync soft-failed — recover via catalogOnly.
  if (fnRes.catalogSynced === false) {
    onProgress?.(88, 'Guide assets are live — retrying public directory catalog sync...');
    try {
      const catalogRes = await callPublishTourManifest(demoId, undefined, {}, true);
      if (!catalogRes?.success) {
        throw new Error('catalog-only sync did not report success');
      }
    } catch (err: any) {
      throw new Error(
        `Guide is uploaded, but the public directory catalog failed to update (${err?.message || 'unknown error'}). Open the guide by URL, then retry Publish to refresh the catalog.`
      );
    }
  }

  onProgress?.(92, 'Locking published state and aligning step order...');

  // Update demo document in Firestore/LocalStorage (include published stepOrder for catalog counts)
  await updateDemo(demoId, {
    isPublished: true,
    publishedManifestUrl: manifestUrl,
    stepOrder: publishedStepOrder
  });

  // Cache the Edge-rewritten manifest (versioned snapshot URLs) when the callable returns it
  const cachedManifest = (fnRes as any)?.manifest || manifest;
  localStorage.setItem(`manifest_${demoId}`, JSON.stringify(cachedManifest));
  if (demo.slug) {
    localStorage.setItem(`manifest_${demo.slug}`, JSON.stringify(cachedManifest));
  }

  return { manifestUrl, manifest: cachedManifest };
}

/**
 * Load static Edge Catalog for Zero-Database Public Portal Landing Page
 */
export async function loadPublicCatalog(): Promise<DemoDocument[]> {
  const r2Config = getR2Config();
  if (r2Config.publicUrl) {
    const catalogUrl = `${r2Config.publicUrl.replace(/\/$/, '')}/demos/catalog.json`;
    try {
      const res = await fetch(catalogUrl);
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
  }

  return [];
}

function buildManifestFromDemoAndSteps(demo: DemoDocument, steps: StepDocument[]): TourManifest {
  const orderedSteps: StepDocument[] = [];
  if (demo.stepOrder && demo.stepOrder.length > 0) {
    demo.stepOrder.forEach((id) => {
      const step = steps.find((s) => s.id === id);
      if (step) orderedSteps.push(step);
    });
    for (const step of steps) {
      if (!demo.stepOrder.includes(step.id)) orderedSteps.push(step);
    }
  } else {
    orderedSteps.push(...steps);
  }

  return {
    version: '1.0.0',
    demoId: demo.id,
    slug: demo.slug,
    title: demo.title,
    description: demo.description,
    coverImageUrl: demo.coverImageUrl,
    isFeatured: demo.isFeatured,
    totalSteps: orderedSteps.length,
    theme: demo.theme,
    displayMode: demo.displayMode || 'standard',
    showStepProgress: demo.showStepProgress ?? true,
    allowStepJumping: demo.allowStepJumping ?? true,
    globalDomModifications: demo.globalDomModifications,
    defaultStepSettings: demo.defaultStepSettings,
    publishedAt: new Date().toISOString(),
    steps: orderedSteps.map((s, idx) => ({
      stepId: s.id,
      stepIndex: idx,
      title: s.title,
      description: s.description,
      targetSelector: s.targetSelector,
      targetCoordinates: s.targetCoordinates,
      placement: s.placement,
      triggerType: s.triggerType,
      stepType: s.stepType || 'tooltip',
      showBeacon: s.showBeacon !== false,
      showSpotlight: s.showSpotlight === true,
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
      snapshotUrl: s.snapshotUrl
    }))
  };
}

/**
 * Load TourManifest for Studio/authoring contexts (may use Firestore).
 * Public player must use publicTourService.loadPublicTourManifest instead.
 */
export async function loadPublicTourManifest(demoIdOrSlug: string, isPreview = false): Promise<TourManifest> {
  // Preview: prefer live draft from local/Firestore over a stale published cache
  if (isPreview) {
    try {
      const demo = await getDemo(demoIdOrSlug);
      if (demo) {
        const steps = await getSteps(demo.id);
        if (steps.length > 0) {
          return buildManifestFromDemoAndSteps(demo, steps);
        }
      }
    } catch {
      // Fall through to network / cache paths
    }
  }

  const r2Config = getR2Config();
  let sawNotFound = false;
  let sawNetworkFailure = false;

  // Network-first R2 (never serve unpublished 404s from localStorage)
  if (!isPreview && r2Config.publicUrl) {
    const cleanPublicUrl = r2Config.publicUrl.replace(/\/$/, '');
    const r2ManifestUrl = `${cleanPublicUrl}/demos/${demoIdOrSlug}/manifest.json`;
    try {
      const res = await fetch(r2ManifestUrl, { cache: 'no-cache' });
      if (res.ok) {
        const manifest = (await res.json()) as TourManifest;
        try {
          localStorage.setItem(`manifest_${demoIdOrSlug}`, JSON.stringify(manifest));
        } catch {}
        return manifest;
      }
      if (res.status === 404) {
        sawNotFound = true;
        try {
          localStorage.removeItem(`manifest_${demoIdOrSlug}`);
        } catch {}
      }
    } catch {
      sawNetworkFailure = true;
    }

    try {
      const catalog = await loadPublicCatalog();
      const match = catalog.find((c) => c.slug === demoIdOrSlug || c.id === demoIdOrSlug);
      if (match) {
        const slugManifestUrl = `${cleanPublicUrl}/demos/${match.id}/manifest.json`;
        const res = await fetch(slugManifestUrl, { cache: 'no-cache' });
        if (res.ok) {
          const manifest = (await res.json()) as TourManifest;
          try {
            localStorage.setItem(`manifest_${demoIdOrSlug}`, JSON.stringify(manifest));
          } catch {}
          return manifest;
        }
        if (res.status === 404) {
          sawNotFound = true;
          try {
            localStorage.removeItem(`manifest_${demoIdOrSlug}`);
            if (match.slug) localStorage.removeItem(`manifest_${match.slug}`);
            localStorage.removeItem(`manifest_${match.id}`);
          } catch {}
        }
      }
    } catch {
      sawNetworkFailure = true;
    }
  }

  // Offline-only cache fallback (never after confirmed 404 / unpublish)
  if (!isPreview && sawNetworkFailure && !sawNotFound) {
    const localCached = localStorage.getItem(`manifest_${demoIdOrSlug}`);
    if (localCached) {
      try {
        return JSON.parse(localCached);
      } catch {}
    }
  }

  // Construct from local/Firestore store
  const demo = await getDemo(demoIdOrSlug);
  if (!demo) throw new Error(`Walkthrough "${demoIdOrSlug}" not found`);

  const steps = await getSteps(demo.id);
  return buildManifestFromDemoAndSteps(demo, steps);
}

/**
 * Unpublish a Demo (Revert to Draft status)
 */
export async function unpublishDemo(demoId: string): Promise<void> {
  assertEdgeWriteAllowed('unpublish');

  const demo = await getDemo(demoId);
  const fnRes = await callUnpublishTourManifest(demoId);
  if (!fnRes?.success) {
    throw new Error(
      'Unpublish failed: Cloud Function did not confirm Edge removal. The guide may still be live on the CDN. Please retry.'
    );
  }

  // Keep local draft flag in sync after Edge success
  await updateDemo(demoId, { isPublished: false, publishedManifestUrl: undefined });

  try {
    localStorage.removeItem(`manifest_${demoId}`);
    if (demo?.slug) {
      localStorage.removeItem(`manifest_${demo.slug}`);
    }
  } catch {}
}

export const createDefaultBlankSnapshot = (stepId: string, title?: string, desc?: string): DOMSnapshot => ({
  id: `snap_${Date.now()}`,
  stepId,
  url: 'https://navigate.rotaractsouthasia.org',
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
