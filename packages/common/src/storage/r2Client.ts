/**
 * Server-side R2 upload helpers using S3-compatible credentials.
 * MUST NOT be imported by packages/client or packages/ext-tour.
 * Browser code must use Cloud Function presigned URLs / publishTourManifest instead.
 */
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { R2Config, TourManifest } from '../types/demo';
import { DOMSnapshot } from '../types/snapshot';

export function createR2Client(config: R2Config): S3Client {
  return new S3Client({
    region: 'auto',
    endpoint: `https://${config.accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey
    }
  });
}

/**
 * Upload DOM Snapshot JSON to Cloudflare R2
 * Path: demos/{demoId}/snapshots/{stepId}.json
 */
export async function uploadDOMSnapshotToR2(
  config: R2Config,
  demoId: string,
  stepId: string,
  snapshot: DOMSnapshot
): Promise<string> {
  const client = createR2Client(config);
  const key = `demos/${demoId}/snapshots/${stepId}.json`;
  const body = JSON.stringify(snapshot);

  const command = new PutObjectCommand({
    Bucket: config.bucketName,
    Key: key,
    Body: body,
    ContentType: 'application/json',
    CacheControl: 'public, max-age=60, s-maxage=300, must-revalidate'
  });

  await client.send(command);

  const baseUrl = config.publicUrl.replace(/\/$/, '');
  return `${baseUrl}/${key}`;
}

/**
 * Upload compiled static manifest.json to Cloudflare R2
 * Path: demos/{demoId}/manifest.json
 */
export async function uploadManifestToR2(
  config: R2Config,
  demoId: string,
  manifest: TourManifest
): Promise<string> {
  const client = createR2Client(config);
  const key = `demos/${demoId}/manifest.json`;
  const body = JSON.stringify(manifest, null, 2);

  const command = new PutObjectCommand({
    Bucket: config.bucketName,
    Key: key,
    Body: body,
    ContentType: 'application/json',
    CacheControl: 'public, max-age=300, s-maxage=3600'
  });

  await client.send(command);

  const baseUrl = config.publicUrl.replace(/\/$/, '');
  return `${baseUrl}/${key}`;
}
