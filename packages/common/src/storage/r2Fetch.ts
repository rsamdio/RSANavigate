import { TourManifest } from '../types/demo';
import { DOMSnapshot } from '../types/snapshot';

/**
 * Public Viewer Engine: Fetch static manifest.json directly from R2/CDN
 * Zero database connections / zero Firestore reads.
 */
export async function fetchManifestFromR2(manifestUrl: string): Promise<TourManifest> {
  const response = await fetch(manifestUrl, {
    method: 'GET',
    headers: {
      Accept: 'application/json'
    }
  });

  if (!response.ok) {
    throw new Error(`Failed to load demo manifest (${response.status} ${response.statusText})`);
  }

  return (await response.json()) as TourManifest;
}

/**
 * Public Viewer Engine: Fetch snapshot JSON directly from R2/CDN
 */
export async function fetchSnapshotFromR2(snapshotUrl: string): Promise<DOMSnapshot> {
  const response = await fetch(snapshotUrl, {
    method: 'GET',
    headers: {
      Accept: 'application/json'
    }
  });

  if (!response.ok) {
    throw new Error(`Failed to load step snapshot (${response.status} ${response.statusText})`);
  }

  return (await response.json()) as DOMSnapshot;
}
