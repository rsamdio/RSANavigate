import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
  DeleteObjectsCommand,
  ListObjectsV2Command,
  HeadObjectCommand
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

initializeApp();
const db = getFirestore();

// Helper to create Cloudflare R2 S3 Client using server-side environment secrets
function getR2Client(): { client: S3Client; bucketName: string; publicUrl: string } {
  const accountId = process.env.R2_ACCOUNT_ID || '';
  const accessKeyId = process.env.R2_ACCESS_KEY_ID || '';
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY || '';
  const bucketName = process.env.R2_BUCKET_NAME || 'interactive-demos';
  const publicUrl = process.env.R2_PUBLIC_URL || 'https://pub-tour.r2.dev';

  if (!accountId || !accessKeyId || !secretAccessKey) {
    throw new HttpsError(
      'failed-precondition',
      'Cloudflare R2 credentials are not configured. Set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY in packages/functions/.env'
    );
  }

  // requestChecksumCalculation / responseChecksumValidation: AWS SDK v3 flexible checksums
  // break Cloudflare R2 presigned PUTs (CRC32 query params / ERR_SSL_BAD_RECORD_MAC_ALERT).
  const client = new S3Client({
    region: 'auto',
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId,
      secretAccessKey
    },
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED'
  } as any);

  return { client, bucketName, publicUrl };
}

/** Shared options for large Edge publish / wipe callables */
const HEAVY_CALL_OPTS = {
  cors: true as const,
  timeoutSeconds: 540,
  memory: '1GiB' as const
};

const PLACEHOLDER_AUTHOR_IDS = new Set(['', 'creator', 'local_creator', 'author_admin_local']);

function isPlaceholderAuthorId(authorId: string): boolean {
  return PLACEHOLDER_AUTHOR_IDS.has(authorId.trim());
}

// Helper to verify user is authenticated and authorized via Firestore /users/{uid} document
interface AuthResult {
  uid: string;
  email: string;
  isSuperAdmin: boolean;
  role: 'super_admin' | 'creator';
}

async function verifyAuthorizedCreator(auth: { uid: string; token: { email?: string } } | undefined): Promise<AuthResult> {
  if (!auth) {
    throw new HttpsError(
      'unauthenticated',
      'You must be signed in to perform this operation.'
    );
  }

  const uid = auth.uid;
  const email = (auth.token.email || '').toLowerCase();

  // 1. Query Firestore /users/{uid} document for role
  const userDocRef = db.collection('users').doc(uid);
  let userDoc = await userDocRef.get();

  if (userDoc.exists) {
    const userData = userDoc.data();
    const role = userData?.role;

    if (role === 'super_admin') {
      return { uid, email, isSuperAdmin: true, role: 'super_admin' };
    }

    if (role === 'creator') {
      return { uid, email, isSuperAdmin: false, role: 'creator' };
    }

    throw new HttpsError(
      'permission-denied',
      'Access Denied: You do not have permission to access the NAVIGATE Studio. Please contact the Super Admin.'
    );
  }

  // 2. Check if pre-provisioned by email in /users collection
  if (email) {
    const emailQuery = await db.collection('users').where('email', '==', email).limit(1).get();
    if (!emailQuery.empty) {
      const preDoc = emailQuery.docs[0];
      const preData = preDoc.data();
      const role = preData?.role === 'super_admin' ? 'super_admin' : 'creator';

      // Link real UID to user doc
      await userDocRef.set({
        uid,
        email,
        displayName: preData.displayName || email.split('@')[0],
        role,
        createdAt: preData.createdAt || Date.now(),
        updatedAt: Date.now()
      }, { merge: true });

      // Clean up placeholder doc if ID was different
      if (preDoc.id !== uid) {
        await preDoc.ref.delete().catch(() => {});
      }

      return { uid, email, isSuperAdmin: role === 'super_admin', role };
    }
  }

  // 3. First-user self-bootstrapping: If the /users collection is completely empty,
  // the first user to authenticate automatically becomes the initial Super Admin.
  const usersSnapshot = await db.collection('users').limit(1).get();
  if (usersSnapshot.empty) {
    await userDocRef.set({
      uid,
      email,
      role: 'super_admin',
      createdAt: Date.now(),
      updatedAt: Date.now()
    });
    return { uid, email, isSuperAdmin: true, role: 'super_admin' };
  }

  // 4. Do NOT create pending user documents. Deny access immediately.
  throw new HttpsError(
    'permission-denied',
    'Access Denied: You do not have permission to access the NAVIGATE Studio. Please contact the Super Admin.'
  );
}

const SAFE_ID_RE = /^[a-zA-Z0-9_-]+$/;

function assertSafeId(value: string, label: string): void {
  if (!value || !SAFE_ID_RE.test(value)) {
    throw new HttpsError('invalid-argument', `Invalid ${label}. Use only letters, numbers, underscore, and hyphen.`);
  }
}

/**
 * Ensure the caller owns the demo (or is super_admin). Allows create-time uploads when the doc is missing.
 * Missing/empty authorId is denied for non-super-admins (no open takeover of legacy docs).
 */
async function assertDemoAccess(
  caller: AuthResult,
  demoId: string,
  options?: { allowMissing?: boolean }
): Promise<Record<string, any> | null> {
  assertSafeId(demoId, 'demoId');
  const snap = await db.collection('demos').doc(demoId).get();
  if (!snap.exists) {
    if (options?.allowMissing) return null;
    throw new HttpsError('not-found', 'Guide not found.');
  }
  const data = snap.data() || {};
  if (caller.isSuperAdmin) return data;
  const authorId = typeof data.authorId === 'string' ? data.authorId.trim() : '';
  // Unclaimed / legacy placeholder owners: allow the signed-in creator and claim authorship.
  if (isPlaceholderAuthorId(authorId)) {
    await db.collection('demos').doc(demoId).set(
      {
        authorId: caller.uid,
        authorEmail: caller.email || data.authorEmail || '',
        updatedAt: Date.now()
      },
      { merge: true }
    );
    return { ...data, authorId: caller.uid };
  }
  if (authorId !== caller.uid) {
    throw new HttpsError('permission-denied', 'You do not own this guide.');
  }
  return data;
}

/**
 * Callable Function: getPresignedUploadUrl
 * Generates a secure, temporary S3/R2 presigned PUT URL for uploading DOM snapshots.
 * Zero secrets are exposed to the client browser.
 */
export const getPresignedUploadUrl = onCall({ cors: true }, async (request) => {
  const caller = await verifyAuthorizedCreator(request.auth);

  const { demoId, stepId, contentType = 'application/json' } = request.data;

  if (!demoId || !stepId) {
    throw new HttpsError('invalid-argument', 'Missing demoId or stepId.');
  }
  assertSafeId(demoId, 'demoId');
  assertSafeId(stepId, 'stepId');
  await assertDemoAccess(caller, demoId, { allowMissing: true });

  const { client, bucketName, publicUrl } = getR2Client();
  const isCover = stepId === 'cover' || contentType.startsWith('image/');
  const key = isCover ? `demos/${demoId}/cover.webp` : `demos/${demoId}/snapshots/${stepId}.json`;
  const cacheControl = 'public, max-age=60, s-maxage=300, must-revalidate';

  const command = new PutObjectCommand({
    Bucket: bucketName,
    Key: key,
    ContentType: contentType,
    // Short TTL + revalidate so republished snapshots are not stuck behind year-long immutable CDN caches
    CacheControl: cacheControl
  });

  // Generate 15-minute presigned upload URL
  const uploadUrl = await getSignedUrl(client, command, { expiresIn: 900 });
  const finalPublicUrl = `${publicUrl.replace(/\/$/, '')}/${key}`;

  return {
    uploadUrl,
    publicUrl: finalPublicUrl,
    key,
    cacheControl,
    contentType
  };
});

/**
 * Helper: Sync all published walkthroughs into static Edge catalog.json on Cloudflare R2
 */
async function syncCatalogToR2(client: any, bucketName: string, publicUrl: string) {
  const publishedDocs = await db.collection('demos').where('isPublished', '==', true).get();
  const catalogEntries = publishedDocs.docs.map((d) => {
    const data = d.data();
    const stepOrder = data.stepOrder || [];
    return {
      id: d.id,
      slug: data.slug || d.id,
      title: data.title || 'Interactive Guide',
      description: data.description || '',
      coverImageUrl: data.coverImageUrl || '',
      isFeatured: data.isFeatured || false,
      tags: data.tags || [],
      stepOrder,
      stepCount: Array.isArray(stepOrder) ? stepOrder.length : 0,
      createdAt: data.createdAt || Date.now(),
      updatedAt: data.updatedAt || Date.now(),
      isPublished: true,
      publishedManifestUrl: data.publishedManifestUrl || `${publicUrl}/demos/${d.id}/manifest.json`
    };
  });

  await client.send(
    new PutObjectCommand({
      Bucket: bucketName,
      Key: 'demos/catalog.json',
      Body: JSON.stringify(catalogEntries, null, 2),
      ContentType: 'application/json',
      CacheControl: 'public, max-age=60, s-maxage=300, must-revalidate'
    })
  );
}

/**
 * Helper: Notify IndexNow API of newly published, updated, or unpublished guide URLs
 */
async function notifyIndexNow(urlList: string[]) {
  try {
    const key = process.env.INDEXNOW_KEY || 'e4b54e7e62a343df89961d1ea009e530';
    const host = 'navigate.rsamdio.org';
    const payload = {
      host,
      key,
      keyLocation: `https://${host}/${key}.txt`,
      urlList
    };

    const res = await fetch('https://api.indexnow.org/indexnow', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify(payload)
    });

    console.log(`[notifyIndexNow] Dispatched ${urlList.length} URL(s) to IndexNow (HTTP ${res.status})`);
  } catch (err) {
    console.warn('[notifyIndexNow] Notice: IndexNow notification failed (non-blocking):', err);
  }
}

/**
 * Callable Function: publishTourManifest
 * Compiles and directly publishes manifest.json, step HTML snapshots, and edge catalog.json to Cloudflare R2.
 */
export const publishTourManifest = onCall(HEAVY_CALL_OPTS, async (request) => {
  const caller = await verifyAuthorizedCreator(request.auth);

  const { demoId, manifest, snapshots = {}, catalogOnly = false } = request.data;

  if (!demoId || (!manifest && !catalogOnly)) {
    throw new HttpsError('invalid-argument', 'Missing demoId or manifest payload.');
  }
  await assertDemoAccess(caller, demoId);

  const { client, bucketName, publicUrl } = getR2Client();
  const cleanPublicUrl = publicUrl.replace(/\/$/, '');

  if (catalogOnly) {
    let catalogSynced = false;
    let lastErr: unknown = null;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        await syncCatalogToR2(client, bucketName, publicUrl);
        catalogSynced = true;
        break;
      } catch (err) {
        lastErr = err;
        console.error(`[publishTourManifest] catalogOnly attempt ${attempt}/3 failed:`, err);
        if (attempt < 3) await new Promise((r) => setTimeout(r, 250 * attempt));
      }
    }
    if (!catalogSynced) {
      throw new HttpsError(
        'internal',
        `Edge catalog sync failed after retries: ${lastErr instanceof Error ? lastErr.message : String(lastErr)}`
      );
    }
    return { success: true, catalogSynced: true };
  }

  const reservedSlugs = ['admin', 'view', 'auth', 'studio', 'terms', 'privacy', 'login', 'api', 'static'];
  const publishSlug = typeof manifest?.slug === 'string' ? manifest.slug.trim().toLowerCase() : '';
  if (publishSlug) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(publishSlug) || reservedSlugs.includes(publishSlug)) {
      throw new HttpsError('invalid-argument', 'Invalid or reserved vanity slug.');
    }
    const slugClash = await db.collection('demos').where('slug', '==', publishSlug).limit(5).get();
    const taken = slugClash.docs.some((d) => d.id !== demoId);
    if (taken) {
      throw new HttpsError('invalid-argument', `Slug "${publishSlug}" is already in use.`);
    }
  }

  const SNAPSHOT_CACHE_CONTROL = 'public, max-age=60, s-maxage=300, must-revalidate';
  const publishCacheBust = String(
    (manifest as any)?.publishedAt
      ? Date.parse((manifest as any).publishedAt) || Date.now()
      : Date.now()
  );

  // 1. Upload all provided step DOM snapshots to R2
  const securedStepIds = new Set<string>();
  const snapshotEntries = Object.entries(snapshots as Record<string, any>);
  for (const [stepId, snapObj] of snapshotEntries) {
    if (snapObj) {
      const snapKey = `demos/${demoId}/snapshots/${stepId}.json`;
      await client.send(
        new PutObjectCommand({
          Bucket: bucketName,
          Key: snapKey,
          Body: JSON.stringify(snapObj),
          ContentType: 'application/json',
          CacheControl: SNAPSHOT_CACHE_CONTROL
        })
      );
      securedStepIds.add(stepId);
    }
  }

  // 1.5 For steps not in the callable payload: recover from Firestore/Storage, or verify
  // the client already presigned-PUT the canonical R2 object. Never invent public URLs for holes.
  if (manifest.steps && Array.isArray(manifest.steps)) {
    for (const step of manifest.steps) {
      const stepId = step.stepId || step.id;
      if (!stepId || securedStepIds.has(stepId)) continue;

      let secured = false;
      try {
        const docSnap = await db.collection('demos').doc(demoId).collection('snapshots').doc(stepId).get();
        let snapData = docSnap.data()?.snapshot;
        if (!snapData) {
          const bucket = getStorage().bucket();
          const file = bucket.file(`drafts/${demoId}/snapshots/${stepId}.json`);
          const [exists] = await file.exists();
          if (exists) {
            const [contents] = await file.download();
            snapData = JSON.parse(contents.toString('utf-8'));
          }
        }
        if (snapData) {
          await client.send(
            new PutObjectCommand({
              Bucket: bucketName,
              Key: `demos/${demoId}/snapshots/${stepId}.json`,
              Body: JSON.stringify(snapData),
              ContentType: 'application/json',
              CacheControl: SNAPSHOT_CACHE_CONTROL
            })
          );
          secured = true;
        }
      } catch (err) {
        console.warn(`Fallback R2 snapshot sync notice for step ${stepId}:`, err);
      }

      if (!secured) {
        try {
          await client.send(
            new HeadObjectCommand({
              Bucket: bucketName,
              Key: `demos/${demoId}/snapshots/${stepId}.json`
            })
          );
          secured = true;
        } catch {
          // Object missing on Edge
        }
      }

      if (secured) securedStepIds.add(stepId);
    }

    const missingSteps = manifest.steps
      .map((s: any) => s.stepId || s.id)
      .filter((id: unknown): id is string => typeof id === 'string' && id.length > 0 && !securedStepIds.has(id));
    if (missingSteps.length > 0) {
      throw new HttpsError(
        'failed-precondition',
        `Publish blocked: ${missingSteps.length} step snapshot(s) missing on Edge (${missingSteps.slice(0, 4).join(', ')}${missingSteps.length > 4 ? '…' : ''}). Open those steps in Studio and retry.`
      );
    }
  }

  // 2. Absolute R2 snapshot URLs with cache-bust (only after every step is secured above)
  if (manifest.steps && Array.isArray(manifest.steps)) {
    for (const step of manifest.steps) {
      const stepId = step.stepId || step.id;
      if (stepId) {
        step.snapshotUrl = `${cleanPublicUrl}/demos/${demoId}/snapshots/${stepId}.json?v=${publishCacheBust}`;
      }
    }
  }

  // 3. Upload compiled manifest.json to R2
  const key = `demos/${demoId}/manifest.json`;
  const body = JSON.stringify(manifest, null, 2);

  const command = new PutObjectCommand({
    Bucket: bucketName,
    Key: key,
    Body: body,
    ContentType: 'application/json',
    CacheControl: 'public, max-age=60, s-maxage=300, must-revalidate'
  });

  await client.send(command);

  const finalPublicManifestUrl = `${cleanPublicUrl}/${key}`;

  // 4. Update Firestore demo status + align stepOrder to published manifest sequence
  // so catalog stepCount matches the live player (not a stale draft stepOrder).
  const publishedStepOrder = Array.isArray(manifest.steps)
    ? manifest.steps
        .map((s: any) => s.stepId || s.id)
        .filter((id: unknown): id is string => typeof id === 'string' && id.length > 0)
    : [];

  await db.collection('demos').doc(demoId).set(
    {
      isPublished: true,
      publishedManifestUrl: finalPublicManifestUrl,
      updatedAt: Date.now(),
      ...(publishedStepOrder.length > 0 ? { stepOrder: publishedStepOrder } : {})
    },
    { merge: true }
  );

  // 5. Sync static edge catalog on R2 (retry). Manifest is already live — do not throw away
  // a successful Edge publish; return catalogSynced:false so the client can catalogOnly-retry.
  let catalogSynced = false;
  let lastCatalogError: unknown = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      await syncCatalogToR2(client, bucketName, cleanPublicUrl);
      catalogSynced = true;
      break;
    } catch (err) {
      lastCatalogError = err;
      console.error(
        `[publishTourManifest] catalog sync attempt ${attempt}/3 failed for ${demoId}:`,
        err
      );
      if (attempt < 3) {
        await new Promise((r) => setTimeout(r, 250 * attempt));
      }
    }
  }
  if (!catalogSynced) {
    console.error(
      `[publishTourManifest] catalog sync exhausted retries for ${demoId}:`,
      lastCatalogError
    );
  }

  // 6. Push real-time update to IndexNow search engines (Bing, Yandex, etc.)
  const guideSlug = (manifest as any).slug || demoId;
  const notifyUrls = new Set<string>([
    `https://navigate.rsamdio.org/view/${guideSlug}`,
    `https://navigate.rsamdio.org/${guideSlug}`,
    'https://navigate.rsamdio.org/'
  ]);
  if (demoId !== guideSlug) {
    notifyUrls.add(`https://navigate.rsamdio.org/view/${demoId}`);
  }
  await notifyIndexNow(Array.from(notifyUrls));

  return {
    success: true,
    manifestUrl: finalPublicManifestUrl,
    catalogSynced,
    // Return rewritten manifest (versioned snapshot URLs) so clients cache the live Edge shape
    manifest
  };
});

/**
 * Callable Function: setUserRole (Super Admin only)
 * Updates user role in Firestore /users/{targetUid}
 */
export const setUserRole = onCall(async (request) => {
  const caller = await verifyAuthorizedCreator(request.auth);

  if (!caller.isSuperAdmin) {
    throw new HttpsError(
      'permission-denied',
      'Only Super Administrators can manage user permissions.'
    );
  }

  const { targetUid, role, email, displayName } = request.data;

  if (!targetUid || !['super_admin', 'creator'].includes(role)) {
    throw new HttpsError('invalid-argument', 'Invalid targetUid or role (must be super_admin or creator).');
  }

  // Super admin protection: Super admin cannot demote themselves
  if (targetUid === caller.uid && role !== 'super_admin') {
    throw new HttpsError(
      'permission-denied',
      'Super Administrators cannot demote their own account.'
    );
  }

  // Super admin protection: Existing super admins cannot be demoted
  const targetDoc = await db.collection('users').doc(targetUid).get();
  if (targetDoc.exists && targetDoc.data()?.role === 'super_admin' && role !== 'super_admin') {
    throw new HttpsError(
      'permission-denied',
      'Super Administrator accounts cannot be demoted.'
    );
  }

  await db.collection('users').doc(targetUid).set(
    {
      uid: targetUid,
      ...(email ? { email: email.toLowerCase() } : {}),
      ...(displayName ? { displayName } : {}),
      role,
      updatedAt: Date.now()
    },
    { merge: true }
  );

  return { success: true };
});

/**
 * Callable Function: deleteUser (Super Admin only)
 * Deletes user document from Firestore /users/{targetUid}
 */
export const deleteUser = onCall(async (request) => {
  const caller = await verifyAuthorizedCreator(request.auth);

  if (!caller.isSuperAdmin) {
    throw new HttpsError(
      'permission-denied',
      'Only Super Administrators can delete users.'
    );
  }

  const { targetUid } = request.data;

  if (!targetUid) {
    throw new HttpsError('invalid-argument', 'Missing targetUid.');
  }

  // Super admin protection: Cannot delete self
  if (targetUid === caller.uid) {
    throw new HttpsError(
      'permission-denied',
      'Super Administrators cannot delete their own account.'
    );
  }

  // Super admin protection: Cannot delete other super admins
  const targetDoc = await db.collection('users').doc(targetUid).get();
  if (targetDoc.exists && targetDoc.data()?.role === 'super_admin') {
    throw new HttpsError(
      'permission-denied',
      'Super Administrator accounts cannot be deleted.'
    );
  }

  await db.collection('users').doc(targetUid).delete();

  return { success: true };
});

/**
 * Callable Function: listUsers (Super Admin only)
 * Returns all user documents from Firestore /users
 */
export const listUsers = onCall(async (request) => {
  const caller = await verifyAuthorizedCreator(request.auth);

  if (!caller.isSuperAdmin) {
    throw new HttpsError(
      'permission-denied',
      'Only Super Administrators can view user list.'
    );
  }

  const snapshot = await db.collection('users').get();
  const users = snapshot.docs.map((d) => ({
    uid: d.id,
    ...d.data()
  }));

  return { users };
});

/**
 * Callable Function: getDraftSnapshot
 * Fetches a draft DOM snapshot server-side with zero CORS restrictions.
 */
export const getDraftSnapshot = onCall(async (request) => {
  const caller = await verifyAuthorizedCreator(request.auth);
  const { demoId, stepId } = request.data || {};
  if (!demoId || !stepId) {
    throw new HttpsError('invalid-argument', 'Missing demoId or stepId.');
  }
  if (typeof stepId !== 'string') {
    throw new HttpsError('invalid-argument', 'stepId must be a string.');
  }
  await assertDemoAccess(caller, demoId);

  const cleanStepId = stepId.replace(/^local:\/\/snapshots\/[^/]+\//, '').replace(/\.json$/, '');
  assertSafeId(cleanStepId, 'stepId');

  try {
    const bucket = getStorage().bucket();
    const file = bucket.file(`drafts/${demoId}/snapshots/${cleanStepId}.json`);
    const [exists] = await file.exists();
    if (exists) {
      const [contents] = await file.download();
      return JSON.parse(contents.toString('utf-8'));
    }
  } catch (err) {
    console.warn('Storage snapshot download error in Cloud Function:', err);
  }

  return null;
});

/**
 * Callable Function: deleteTourAssets
 * Securely completely wipes a guide from all server-side infrastructure:
 * Cloudflare R2 edge (manifest + ALL snapshots), Firebase Storage, Firestore subcollections,
 * and re-syncs the public edge catalog.json.
 */
export const deleteTourAssets = onCall(HEAVY_CALL_OPTS, async (request) => {
  const caller = await verifyAuthorizedCreator(request.auth);
  const { demoId } = request.data || {};
  if (!demoId) {
    throw new HttpsError('invalid-argument', 'Missing demoId.');
  }
  await assertDemoAccess(caller, demoId);

  console.log(`[deleteTourAssets] Initiating full deletion for demo: ${demoId}`);

  let r2Client: S3Client | null = null;
  let r2BucketName = '';
  let r2PublicUrl = '';

  // 1. Bulk-delete ALL R2 objects under demos/${demoId}/ (manifest + every snapshot)
  try {
    const { client, bucketName, publicUrl } = getR2Client();
    r2Client = client;
    r2BucketName = bucketName;
    r2PublicUrl = publicUrl;

    // List all objects under this demo's prefix
    let continuationToken: string | undefined;
    const keysToDelete: { Key: string }[] = [];

    do {
      const listCmd = new ListObjectsV2Command({
        Bucket: bucketName,
        Prefix: `demos/${demoId}/`,
        ContinuationToken: continuationToken
      });
      const listRes = await client.send(listCmd);
      if (listRes.Contents) {
        listRes.Contents.forEach((obj) => {
          if (obj.Key) keysToDelete.push({ Key: obj.Key });
        });
      }
      continuationToken = listRes.IsTruncated ? listRes.NextContinuationToken : undefined;
    } while (continuationToken);

    if (keysToDelete.length > 0) {
      // S3/R2 DeleteObjects supports up to 1000 keys per request
      const CHUNK_SIZE = 1000;
      for (let i = 0; i < keysToDelete.length; i += CHUNK_SIZE) {
        const chunk = keysToDelete.slice(i, i + CHUNK_SIZE);
        await client.send(new DeleteObjectsCommand({
          Bucket: bucketName,
          Delete: { Objects: chunk, Quiet: true }
        }));
      }
      console.log(`[deleteTourAssets] Deleted ${keysToDelete.length} R2 objects for ${demoId}`);
    } else {
      console.log(`[deleteTourAssets] No R2 objects found for ${demoId} (may not have been published).`);
    }
  } catch (err) {
    console.error(`[deleteTourAssets] R2 deletion failed for ${demoId}:`, err);
    // Fail closed — do not wipe Firestore ownership if Edge assets may still be public
    throw new HttpsError(
      'internal',
      'Failed to delete guide assets from Edge CDN. Guide kept so you can retry without leaving public orphans.'
    );
  }

  // 2. Delete all draft snapshots from Firebase Storage
  try {
    const bucket = getStorage().bucket();
    await bucket.deleteFiles({ prefix: `drafts/${demoId}/` });
    console.log(`[deleteTourAssets] Firebase Storage drafts deleted for ${demoId}`);
  } catch (err) {
    console.warn(`[deleteTourAssets] Storage deletion failed for ${demoId}:`, err);
  }

  // Fetch slug before deleting demo document for IndexNow de-indexing
  let guideSlug = demoId;
  try {
    const demoSnap = await db.collection('demos').doc(demoId).get();
    if (demoSnap.exists) {
      const d = demoSnap.data();
      if (d?.slug) guideSlug = d.slug;
    }
  } catch {}

  // 3. Delete orphaned Firestore subcollections and root document
  try {
    const demoRef = db.collection('demos').doc(demoId);

    // Batch delete 'steps' subcollection
    const stepsSnapshot = await demoRef.collection('steps').get();
    if (!stepsSnapshot.empty) {
      const batchSteps = db.batch();
      stepsSnapshot.docs.forEach(doc => batchSteps.delete(doc.ref));
      await batchSteps.commit();
      console.log(`[deleteTourAssets] Deleted ${stepsSnapshot.size} steps for ${demoId}`);
    }

    // Batch delete 'snapshots' subcollection
    const snapsSnapshot = await demoRef.collection('snapshots').get();
    if (!snapsSnapshot.empty) {
      const batchSnaps = db.batch();
      snapsSnapshot.docs.forEach(doc => batchSnaps.delete(doc.ref));
      await batchSnaps.commit();
      console.log(`[deleteTourAssets] Deleted ${snapsSnapshot.size} snapshots for ${demoId}`);
    }

    // Finally delete the root demo document
    await demoRef.delete();
    console.log(`[deleteTourAssets] Root demo document deleted for ${demoId}`);
  } catch (err) {
    console.error(`[deleteTourAssets] Firestore deletion failed for ${demoId}:`, err);
    throw new HttpsError('internal', 'Failed to completely wipe tour assets from database.');
  }

  // 4. Re-sync public edge catalog.json so the guide disappears from the public portal
  if (r2Client) {
    try {
      await syncCatalogToR2(r2Client, r2BucketName, r2PublicUrl);
      console.log(`[deleteTourAssets] Edge catalog.json re-synced after deletion of ${demoId}`);
    } catch (err) {
      console.error(`[deleteTourAssets] catalog sync failed after deleting ${demoId}:`, err);
      throw new HttpsError(
        'internal',
        'Guide assets deleted but edge catalog sync failed. Retry delete or run catalog sync.'
      );
    }
  }

  // 5. Push update to IndexNow search engines so deleted guide URLs are immediately de-indexed
  const deindexUrls = new Set<string>([
    `https://navigate.rsamdio.org/view/${demoId}`,
    `https://navigate.rsamdio.org/${demoId}`,
    'https://navigate.rsamdio.org/'
  ]);
  if (guideSlug && guideSlug !== demoId) {
    deindexUrls.add(`https://navigate.rsamdio.org/view/${guideSlug}`);
    deindexUrls.add(`https://navigate.rsamdio.org/${guideSlug}`);
  }
  await notifyIndexNow(Array.from(deindexUrls));

  return { success: true };
});

/**
 * Callable Function: unpublishTourManifest
 * Removes all R2 edge objects for the guide (manifest + snapshots + cover), marks it unpublished
 * in Firestore, and re-syncs the public edge catalog.json.
 * The Firestore draft document is preserved (guide remains editable in Studio).
 */
export const unpublishTourManifest = onCall(HEAVY_CALL_OPTS, async (request) => {
  const caller = await verifyAuthorizedCreator(request.auth);
  const { demoId } = request.data || {};
  if (!demoId) {
    throw new HttpsError('invalid-argument', 'Missing demoId.');
  }
  await assertDemoAccess(caller, demoId);

  console.log(`[unpublishTourManifest] Unpublishing demo: ${demoId}`);

  // Fetch existing demo doc to get the slug for IndexNow de-indexing
  let guideSlug = demoId;
  try {
    const demoSnap = await db.collection('demos').doc(demoId).get();
    if (demoSnap.exists) {
      const data = demoSnap.data();
      if (data?.slug) {
        guideSlug = data.slug;
      }
    }
  } catch (snapErr) {
    console.warn(`[unpublishTourManifest] Could not fetch slug for ${demoId}:`, snapErr);
  }

  const { client, bucketName, publicUrl } = getR2Client();

  // Wipe all Edge objects under demos/${demoId}/ (not just manifest.json)
  try {
    let continuationToken: string | undefined;
    const keysToDelete: { Key: string }[] = [];
    do {
      const listCmd = new ListObjectsV2Command({
        Bucket: bucketName,
        Prefix: `demos/${demoId}/`,
        ContinuationToken: continuationToken
      });
      const listRes = await client.send(listCmd);
      if (listRes.Contents) {
        listRes.Contents.forEach((obj) => {
          if (obj.Key) keysToDelete.push({ Key: obj.Key });
        });
      }
      continuationToken = listRes.IsTruncated ? listRes.NextContinuationToken : undefined;
    } while (continuationToken);

    if (keysToDelete.length > 0) {
      const CHUNK_SIZE = 1000;
      for (let i = 0; i < keysToDelete.length; i += CHUNK_SIZE) {
        const chunk = keysToDelete.slice(i, i + CHUNK_SIZE);
        await client.send(
          new DeleteObjectsCommand({
            Bucket: bucketName,
            Delete: { Objects: chunk, Quiet: true }
          })
        );
      }
      console.log(`[unpublishTourManifest] Deleted ${keysToDelete.length} R2 objects for ${demoId}`);
    } else {
      // Still attempt explicit manifest delete for older layouts
      await client.send(
        new DeleteObjectCommand({
          Bucket: bucketName,
          Key: `demos/${demoId}/manifest.json`
        })
      );
      console.log(`[unpublishTourManifest] No prefix objects; ensured manifest delete for ${demoId}`);
    }
  } catch (err) {
    console.error(`[unpublishTourManifest] R2 wipe failed for ${demoId}:`, err);
    throw new HttpsError('internal', 'Failed to remove guide from Edge CDN. Unpublish aborted.');
  }

  await db.collection('demos').doc(demoId).set(
    {
      isPublished: false,
      publishedManifestUrl: null,
      updatedAt: Date.now()
    },
    { merge: true }
  );
  console.log(`[unpublishTourManifest] Firestore updated for ${demoId}`);

  try {
    await syncCatalogToR2(client, bucketName, publicUrl);
    console.log(`[unpublishTourManifest] Edge catalog.json re-synced after unpublish of ${demoId}`);
  } catch (err) {
    console.error(`[unpublishTourManifest] catalog sync failed for ${demoId}:`, err);
    throw new HttpsError(
      'internal',
      'Guide unpublished on Edge but catalog sync failed. Retry unpublish to refresh the directory.'
    );
  }

  const deindexUrls = new Set<string>([
    `https://navigate.rsamdio.org/view/${demoId}`,
    `https://navigate.rsamdio.org/${demoId}`,
    'https://navigate.rsamdio.org/'
  ]);
  if (guideSlug && guideSlug !== demoId) {
    deindexUrls.add(`https://navigate.rsamdio.org/view/${guideSlug}`);
    deindexUrls.add(`https://navigate.rsamdio.org/${guideSlug}`);
  }
  await notifyIndexNow(Array.from(deindexUrls));

  return { success: true, catalogSynced: true };
});
