#!/usr/bin/env node

/**
 * NAVIGATE Static Prerendering Engine
 * Generates static HTML shells for all published guides in packages/client/dist:
 *   dist/:slug/index.html
 *   dist/view/:slug/index.html
 *
 * Provides 100% crawlability, instant WhatsApp/LinkedIn OpenGraph previews,
 * and zero-JS accessibility for search engines and social scrapers.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const BASE_URL = 'https://navigate.rsamdio.org';
const EDGE_CATALOG_URL = 'https://nav.rsamdio.org/demos/catalog.json';
const DIST_INDEX_PATH = path.join(rootDir, 'packages/client/dist/index.html');

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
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
    console.warn(`[prerender-guides] Notice: Could not fetch remote edge catalog (${err.message}). Skipping guide prerender.`);
  }
  return [];
}

async function main() {
  console.log('[prerender-guides] Starting static guide prerendering...');

  if (!fs.existsSync(DIST_INDEX_PATH)) {
    console.warn(`[prerender-guides] Warning: ${DIST_INDEX_PATH} not found. Skipping static prerendering.`);
    return;
  }

  const baseHtml = fs.readFileSync(DIST_INDEX_PATH, 'utf8');
  const catalog = await fetchCatalog();

  if (catalog.length === 0) {
    console.log('[prerender-guides] No guides to prerender.');
    return;
  }

  console.log(`[prerender-guides] Prerendering ${catalog.length} guide(s)...`);

  for (const guide of catalog) {
    const slug = guide.slug || guide.id;
    if (!slug) continue;

    const title = guide.title ? `${guide.title} | NAVIGATE - Rotaract South Asia MDIO` : 'Interactive Guide | NAVIGATE';
    const description = guide.description || 'Step-by-step interactive walkthrough and resource guide for Rotaract leaders across South Asia.';
    // Prefer vanity slug URL as canonical (ADR-010); /view/:slug remains an alternate entry
    const canonicalUrl = `${BASE_URL}/${slug}`;
    const coverImage = guide.coverImageUrl || `${BASE_URL}/ogimage.png`;
    const stepCount =
      typeof guide.stepCount === 'number'
        ? guide.stepCount
        : Array.isArray(guide.stepOrder)
          ? guide.stepOrder.length
          : 0;

    // 1. Build HowTo Schema
    const howToSchema = {
      "@context": "https://schema.org",
      "@type": "HowTo",
      "name": guide.title || "Interactive Walkthrough",
      "description": description,
      "image": coverImage,
      "provider": {
        "@type": "Organization",
        "name": "Rotaract South Asia MDIO",
        "url": "https://rsamdio.org"
      },
      "url": canonicalUrl
    };

    // 2. Modify <head> tags
    let html = baseHtml;

    // Replace <title>
    html = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${escapeHtml(title)}</title>`);

    // Replace or inject meta description
    if (html.includes('<meta name="description"')) {
      html = html.replace(/<meta name="description"[^>]*>/, `<meta name="description" content="${escapeHtml(description)}" />`);
    }

    // Prepare tags to inject into <head>
    const injectedHeadTags = `
    <!-- Prerendered Meta & OpenGraph -->
    <link rel="canonical" href="${canonicalUrl}" />
    <meta property="og:title" content="${escapeHtml(title)}" />
    <meta property="og:description" content="${escapeHtml(description)}" />
    <meta property="og:url" content="${canonicalUrl}" />
    <meta property="og:type" content="article" />
    <meta property="og:image" content="${escapeHtml(coverImage)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeHtml(title)}" />
    <meta name="twitter:description" content="${escapeHtml(description)}" />
    <meta name="twitter:image" content="${escapeHtml(coverImage)}" />
    <script type="application/ld+json">${JSON.stringify(howToSchema)}</script>
`;

    html = html.replace('</head>', `${injectedHeadTags}\n</head>`);

    // 3. Inject semantic readable fallback inside <noscript> for crawlers and non-JS clients
    const noscriptFallback = `
    <noscript>
      <main style="font-family: system-ui, -apple-system, sans-serif; max-width: 800px; margin: 0 auto; padding: 2.5rem 1.25rem; color: #0f172a; min-height: 80vh;">
        <nav style="margin-bottom: 2rem; font-size: 0.875rem;">
          <a href="/" style="color: #0c3c60; text-decoration: none; font-weight: 600; display: inline-flex; align-items: center; gap: 0.5rem;">
            ← Back to NAVIGATE Directory
          </a>
        </nav>
        <header style="margin-bottom: 2rem;">
          <span style="display: inline-block; padding: 0.25rem 0.75rem; background: #e0f2fe; color: #0369a1; border-radius: 9999px; font-size: 0.75rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 1rem;">Interactive Walkthrough</span>
          <h1 style="font-size: 2.25rem; font-weight: 800; color: #0c3c60; line-height: 1.25; margin: 0 0 1rem 0;">${escapeHtml(guide.title)}</h1>
          <p style="font-size: 1.125rem; color: #475569; line-height: 1.6; margin: 0;">${escapeHtml(description)}</p>
        </header>
        <div style="background: #ffffff; border: 1px solid #e2e8f0; border-radius: 1rem; padding: 1.75rem; box-shadow: 0 1px 3px rgba(0,0,0,0.05); margin-bottom: 2.5rem;">
          <h2 style="font-size: 1.125rem; font-weight: 700; color: #1e293b; margin: 0 0 1rem 0;">Walkthrough Overview</h2>
          <ul style="margin: 0; padding-left: 1.25rem; color: #475569; line-height: 2;">
            <li><strong>Organization:</strong> Rotaract South Asia Multi-District Information Organization</li>
            <li><strong>Access:</strong> Free, Public &amp; Zero-Registration</li>
            ${stepCount ? `<li><strong>Total Steps:</strong> ${stepCount} interactive checkpoints</li>` : ''}
          </ul>
          <div style="margin-top: 1.75rem;">
            <a href="/${slug}" style="display: inline-block; background: #0c3c60; color: #ffffff; padding: 0.875rem 1.75rem; border-radius: 0.5rem; font-weight: 700; text-decoration: none; transition: background 0.15s ease;">
              Launch Interactive Walkthrough →
            </a>
          </div>
        </div>
      </main>
    </noscript>`;

    if (html.includes('<noscript>')) {
      html = html.replace(/<noscript>[\s\S]*?<\/noscript>/, noscriptFallback.trim());
    } else {
      html = html.replace('</div>\n    <script', `</div>\n${noscriptFallback}\n    <script`);
    }

    // 4. Output to dist/:slug/index.html and dist/view/:slug/index.html
    const paths = [
      path.join(rootDir, 'packages/client/dist', slug),
      path.join(rootDir, 'packages/client/dist/view', slug)
    ];

    for (const dir of paths) {
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'index.html'), html, 'utf8');
    }
  }

  console.log(`[prerender-guides] Successfully prerendered ${catalog.length} guide(s) to static HTML files.`);
}

main().catch((err) => {
  console.error('[prerender-guides] Prerendering error:', err);
  process.exit(1);
});
