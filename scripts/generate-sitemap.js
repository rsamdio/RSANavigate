#!/usr/bin/env node

/**
 * NAVIGATE Dynamic Sitemap & RSS Feed Generator
 * Discovers guides from the Cloudflare R2 Edge Catalog and writes:
 * 1. packages/client/public/sitemap.xml (with Google image extensions & lastmod)
 * 2. packages/client/public/feed.xml (RSS 2.0 Feed for search engines & aggregators)
 * If dist/ exists, writes to dist/ directly as well.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const BASE_URL = 'https://navigate.rsamdio.org';
const EDGE_CATALOG_URL = 'https://nav.rsamdio.org/demos/catalog.json';

function escapeXml(unsafe) {
  if (!unsafe) return '';
  return String(unsafe)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function formatDate(timestamp) {
  if (!timestamp) return new Date().toISOString().split('T')[0];
  const date = new Date(timestamp);
  return isNaN(date.getTime()) ? new Date().toISOString().split('T')[0] : date.toISOString().split('T')[0];
}

function formatRssDate(timestamp) {
  if (!timestamp) return new Date().toUTCString();
  const date = new Date(timestamp);
  return isNaN(date.getTime()) ? new Date().toUTCString() : date.toUTCString();
}

async function fetchCatalog() {
  try {
    const res = await fetch(EDGE_CATALOG_URL, {
      headers: { 'Accept': 'application/json' },
      signal: AbortSignal.timeout(5000)
    });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data)) {
        return data;
      }
    }
  } catch (err) {
    console.warn(`[generate-sitemap] Notice: Could not fetch remote edge catalog (${err.message}). Using local empty fallback.`);
  }
  return [];
}

async function main() {
  console.log('[generate-sitemap] Generating dynamic sitemap.xml and feed.xml...');
  const catalog = await fetchCatalog();
  console.log(`[generate-sitemap] Found ${catalog.length} guide(s) in catalog.`);

  const todayIso = new Date().toISOString().split('T')[0];

  // 1. Build sitemap.xml
  let sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>\n`;
  sitemapXml += `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"\n`;
  sitemapXml += `        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n`;

  // Core Static Routes
  sitemapXml += `  <url>\n`;
  sitemapXml += `    <loc>${BASE_URL}/</loc>\n`;
  sitemapXml += `    <lastmod>${todayIso}</lastmod>\n`;
  sitemapXml += `    <changefreq>daily</changefreq>\n`;
  sitemapXml += `    <priority>1.0</priority>\n`;
  sitemapXml += `  </url>\n`;

  sitemapXml += `  <url>\n`;
  sitemapXml += `    <loc>${BASE_URL}/privacy</loc>\n`;
  sitemapXml += `    <lastmod>${todayIso}</lastmod>\n`;
  sitemapXml += `    <changefreq>monthly</changefreq>\n`;
  sitemapXml += `    <priority>0.3</priority>\n`;
  sitemapXml += `  </url>\n`;

  sitemapXml += `  <url>\n`;
  sitemapXml += `    <loc>${BASE_URL}/terms</loc>\n`;
  sitemapXml += `    <lastmod>${todayIso}</lastmod>\n`;
  sitemapXml += `    <changefreq>monthly</changefreq>\n`;
  sitemapXml += `    <priority>0.3</priority>\n`;
  sitemapXml += `  </url>\n`;

  // Dynamic Walkthrough Routes
  for (const guide of catalog) {
    const slug = guide.slug || guide.id;
    if (!slug) continue;

    const lastmod = formatDate(guide.updatedAt || guide.createdAt);
    const title = escapeXml(guide.title || 'Interactive Guide');
    const coverImage = guide.coverImageUrl;

    // Direct vanity route
    sitemapXml += `  <url>\n`;
    sitemapXml += `    <loc>${BASE_URL}/${slug}</loc>\n`;
    sitemapXml += `    <lastmod>${lastmod}</lastmod>\n`;
    sitemapXml += `    <changefreq>weekly</changefreq>\n`;
    sitemapXml += `    <priority>0.9</priority>\n`;
    if (coverImage) {
      sitemapXml += `    <image:image>\n`;
      sitemapXml += `      <image:loc>${escapeXml(coverImage)}</image:loc>\n`;
      sitemapXml += `      <image:title>${title}</image:title>\n`;
      sitemapXml += `    </image:image>\n`;
    }
    sitemapXml += `  </url>\n`;

    // Standard player view route
    sitemapXml += `  <url>\n`;
    sitemapXml += `    <loc>${BASE_URL}/view/${slug}</loc>\n`;
    sitemapXml += `    <lastmod>${lastmod}</lastmod>\n`;
    sitemapXml += `    <changefreq>weekly</changefreq>\n`;
    sitemapXml += `    <priority>0.8</priority>\n`;
    if (coverImage) {
      sitemapXml += `    <image:image>\n`;
      sitemapXml += `      <image:loc>${escapeXml(coverImage)}</image:loc>\n`;
      sitemapXml += `      <image:title>${title}</image:title>\n`;
      sitemapXml += `    </image:image>\n`;
    }
    sitemapXml += `  </url>\n`;
  }

  sitemapXml += `</urlset>\n`;

  // 2. Build RSS 2.0 Feed (feed.xml)
  let feedXml = `<?xml version="1.0" encoding="UTF-8"?>\n`;
  feedXml += `<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">\n`;
  feedXml += `  <channel>\n`;
  feedXml += `    <title>NAVIGATE | Rotaract South Asia MDIO</title>\n`;
  feedXml += `    <link>${BASE_URL}/</link>\n`;
  feedXml += `    <description>Interactive step-by-step walkthroughs and visual onboarding guides for Rotaract leaders across South Asia.</description>\n`;
  feedXml += `    <language>en-us</language>\n`;
  feedXml += `    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>\n`;
  feedXml += `    <atom:link href="${BASE_URL}/feed.xml" rel="self" type="application/rss+xml"/>\n`;

  for (const guide of catalog) {
    const slug = guide.slug || guide.id;
    if (!slug) continue;

    const pubDate = formatRssDate(guide.createdAt || guide.updatedAt);
    const title = escapeXml(guide.title || 'Interactive Guide');
    const desc = escapeXml(guide.description || 'Step-by-step walkthrough for Rotaract leaders.');

    feedXml += `    <item>\n`;
    feedXml += `      <title>${title}</title>\n`;
    feedXml += `      <link>${BASE_URL}/${slug}</link>\n`;
    feedXml += `      <guid isPermaLink="true">${BASE_URL}/${slug}</guid>\n`;
    feedXml += `      <pubDate>${pubDate}</pubDate>\n`;
    feedXml += `      <description>${desc}</description>\n`;
    feedXml += `    </item>\n`;
  }

  feedXml += `  </channel>\n`;
  feedXml += `</rss>\n`;

  // Target directories
  const targetDirs = [
    path.join(rootDir, 'packages/client/public'),
    path.join(rootDir, 'packages/client/dist')
  ];

  for (const dir of targetDirs) {
    if (fs.existsSync(dir)) {
      const sitemapPath = path.join(dir, 'sitemap.xml');
      const feedPath = path.join(dir, 'feed.xml');
      fs.writeFileSync(sitemapPath, sitemapXml, 'utf8');
      fs.writeFileSync(feedPath, feedXml, 'utf8');
      console.log(`[generate-sitemap] Wrote sitemap.xml & feed.xml to ${path.relative(rootDir, dir)}/`);
    }
  }

  console.log('[generate-sitemap] Successfully generated dynamic sitemap and RSS feed.');
}

main().catch((err) => {
  console.error('[generate-sitemap] Error generating sitemap:', err);
  process.exit(1);
});
