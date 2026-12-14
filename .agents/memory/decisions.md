# Architectural Decision Records (ADRs) & Harness Memory

This document stores key architectural decisions made during development to preserve historical context and prevent future agents from undoing established patterns.

---

## ADR-001: Zero-Database Public Playback Architecture
* **Status**: Accepted & Active
* **Context**: Public viewers visiting walkthroughs must have sub-50ms load times globally without scaling database costs.
* **Decision**: Public viewer (`/view/:demoId`) consumes only static `manifest.json` and cached DOM snapshots hosted on Cloudflare R2 CDN. Firestore is never queried during public playback.
* **Consequence**: $0.00 database bill, infinite scaling for public traffic.

---

## ADR-002: Server-Side Secret Isolation in Cloud Functions
* **Status**: Accepted & Active
* **Context**: Direct S3 credentials in browser bundles pose a risk of unauthorized bucket writes.
* **Decision**: Cloudflare R2 secrets (`R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`) remain in Firebase Cloud Functions environment configs (`packages/functions/.env`). The client uploads via short-lived presigned URLs.
* **Consequence**: Zero secrets in client JavaScript and Chrome Extension code.

---

## ADR-003: 60fps Native Iframe Sticky Scroll Tracking
* **Status**: Accepted & Active
* **Context**: When a user scrolls up or down on long captured pages, fixed-position tooltips must stay accurately pinned to target DOM elements.
* **Decision**: Remove artificial browser window frames. Rehydrate the target DOM full-bleed inside an iframe and bind passive `scroll` & `resize` event listeners to `iframe.contentWindow`. Tooltips and beacons recalculate dynamic coordinates in real time.
* **Consequence**: Walkthroughs feel like a live, native website.

---

## ADR-004: Universal Classy Light Theme
* **Status**: Accepted & Active
* **Context**: Match the official branding and visual positioning of Rotaract South Asia MDIO.
* **Decision**: Universal palette centered on RSA Navy (`#0c3c60`), slate backgrounds, and crisp typography.
* **Consequence**: Clean, trustworthy, non-profit guide portal identity matching `navigate.rsamdio.org`.

---

## ADR-005: Continuous Codebase Index Maintenance
* **Status**: Accepted & Active
* **Context**: As codebase evolves with new components, services, and scripts, out-of-date indexes lead to hallucinated paths, broken symbol lookups, and developer friction.
* **Decision**: Mandate that `.agents/INDEX.md` is updated on every file addition, rename, restructuring, or build, backed by programmatic verification in `scripts/harness-verify.js`.
* **Consequence**: Guaranteed 100% accurate symbol map and zero index drift across the monorepo.

---

## ADR-006: Step Snapshot Reference Immutability & Floating Obstacle Avoidance
* **Status**: Accepted & Active
* **Context**: 
  1. Fallback rendering logic when snapshots are temporarily unresolved must never overwrite the step document's permanent `snapshotUrl` in Firestore or IndexedDB. Doing so irrevocably overwrites unique captured DOM snapshots with sibling placeholders upon save.
  2. Floating UI elements (such as the top-left navigation title card in Public Tour Player) risk occluding anchored tooltips and "Return to highlighted element" action buttons.
* **Decision**: 
  1. In-memory fallback snapshots (`setCurrentSnapshot`) must remain strictly isolated to the local canvas view and never mutate `step.snapshotUrl`.
  2. `computeTooltipPosition` enforces obstacle boundary checks (`ObstacleRect`) to automatically shunt tooltips away from floating headers and critical navigation controls.
  3. Recorded tour ingestion checks `isPlaceholderOnly` to cleanly replace starter placeholders instead of prepending them to the step sequence.
* **Consequence**: Safe editing, zero accidental snapshot mutation, and reliable 0% occlusion in public playback.

---

## ADR-007: Element-Specific Global Design Defaults & Non-Destructive Step Inheritance
* **Status**: Accepted & Active
* **Context**: Authors previously had to configure visual design parameters (theme color, card style, element style, backdrop, target outline, beacon alignment, callout placement) redundantly on every single step. In addition, setting flat global defaults caused semantic dissonance (e.g. configuring card styles for Beacons, or hotspot alignments for Modals), and users needed custom hex color codes rather than just 6 fixed presets. Changing global defaults directly into all steps in Firestore would also be destructive and cause heavy write spikes.
* **Decision**: 
  1. Guide Settings modal is partitioned into **General Settings** (administrative metadata) and **Design & Branding** (`defaultStepSettings`).
  2. Brand Accent Color supports both one-click curated presets and custom Hex code input with live color picker synchronization.
  3. Global Defaults feature dedicated sub-tabs partitioned by element type:
     - **Tooltip Defaults** (`tooltipDefaults`): Card surface style, callout placement, target outline box, page focus & backdrop, pulsing beacon toggle + beacon pin position.
     - **Beacon Defaults** (`beaconDefaults`): Hotspot pin alignment, animation style (pulse/dot/icon), icon picker, target outline, page focus & backdrop. (Excludes card surfaces and callout placements).
     - **Modal Defaults** (`modalDefaults`): Modal card surface style, modal backdrop scrim. (Excludes target outlines, beacons, and callout placements).
  4. Visual properties resolve via read-time non-destructive fallback hierarchy: `Step Override ?? Element-Specific Global Default (stepType + 'Defaults') ?? Flat Global Default ?? System Default`.
  5. New steps auto-seed visual properties directly from the corresponding element-specific defaults.
  6. Authors can explicitly trigger type-aware bulk application ("⚡ Apply Defaults to All Steps") in Tab 2 to update all in-memory steps with their respective element defaults while strictly preserving step content (selectors, coordinates, actions, titles, descriptions).
  7. Public Tour Player manifests (`manifest.defaultStepSettings`) retain element-specific defaults for $0.00 CDN Edge playback parity.
* **Consequence**: Ultra-fast guide styling, strict semantic clarity per element type, granular brand consistency across all steps, and zero write thrashing.

---

## ADR-008: Pre-Production Hardening: Test Player Feedback, Accurate Publish Lifecycle & Manifest Parity
* **Status**: Accepted & Active
* **Context**: 
  1. The Test Player button performed an asynchronous pre-flight save without user feedback, causing uncertainty about whether the click registered.
  2. The Publish Confirmation dialog statically reported "Publicly Accessible & Live" even for unpublished drafts, and lacked vanity slug customization shortcuts.
  3. `loadPublicTourManifest` fallback manifest construction omitted `defaultStepSettings` and step visual tokens (`focusBackdrop`, `targetHighlight`, `buttonLayout`), causing Test Player drafts to diverge from published guides.
  4. Targeted steps risked being misclassified as modals if `defaultStepSettings.stepType === 'modal'`.
  5. The Chrome extension hardcoded port 5173 for local tab discovery, failing on alternative ports like 3000.
* **Decision**: 
  1. Add `isOpeningTestPlayer` state with spinner and `Opening Test...` label on the Test Player button.
  2. Render dynamic status in the Publish dialog (`Live` vs `Draft (Unpublished)`) and provide a 1-click slug editing shortcut to Guide Settings.
  3. Synchronize `loadPublicTourManifest` fallback step mapping and manifest properties with `publishTourManifest`.
  4. Safeguard modal classification to require absent target selectors and coordinates before falling back to global modal defaults.
  5. Broaden extension local tab discovery across all `localhost` and `127.0.0.1` ports.
  6. Support unpublishing guides back to Draft status (`unpublishDemo`).
---

## ADR-009: Monorepo Lifecycle Resilience & Zero-Orphan Storage Architecture
* **Status**: Accepted & Active
* **Context**: Deep trace analysis of the entire creator-to-viewer lifecycle revealed:
  1. `handleSaveAll` dropped 4 fields (`slug`, `defaultStepSettings`, `coverImageUrl`, `isFeatured`), causing silent data loss on manual saves (`Cmd+S`).
  2. Duplicating guides dropped 7 fields and left branching jump buttons pointing to old step IDs.
  3. Deleting guides purged only `manifest.json`, leaving orphaned step snapshots on Cloudflare R2 and stale entries in the public catalog.
  4. Unpublishing was a local-only stub that left live guides on Edge CDN.
  5. Step deletion/duplication left non-contiguous step numbering gaps.
  6. The Advanced tab lacked UI controls for simulated input typing and audio narration.
  7. Public Player progress calculation was off-by-one and `allowStepJumping: false` was never enforced on progress dots.
* **Decision**:
  1. `handleSaveAll` commits all 13 demo fields in batch.
  2. `duplicateDemo` deep-clones all metadata and builds an `oldStepId -> newStepId` lookup to remap `jumpToStep` actions.
  3. `deleteTourAssets` uses `ListObjectsV2Command` to delete all R2 objects under `demos/${demoId}/` and synchronizes `catalog.json`.
  4. `unpublishTourManifest` Cloud Function cleanly purges R2 manifests, updates Firestore, and re-syncs Edge `catalog.json`.
  5. Step numbers are re-sequenced contiguously (`1..N`) after any step addition, deletion, or duplication.
  6. Studio Advanced tab exposes Simulated Input Typing (`textToType`, `typingSpeedMs`, and live canvas test trigger) and Audio Narration (`audioUrl` and inline audio player).
  7. Public Tour Player enforces `allowStepJumping`, corrects progress bar calculation to `((currentStepIndex + 1) / totalSteps) * 100`, and manages audio narration streaming with mute controls.
* **Consequence**: Full lifecycle resilience, zero orphaned storage on R2 or IndexedDB, accurate public directory reflection, and flawless end-to-end authoring and viewing experience.

---

## ADR-010: Zero-Firebase Public Runtime & Omnipresent Search/AI Discovery Architecture
* **Status**: Accepted & Active
* **Context**:
  1. Root imports in `App.tsx` forced `vendor-firebase` (516 kB uncompressed, 122 kB gzip) into `<head>` modulepreloads across all public routes (`/`, `/:slug`, `/view/:demoId`), delaying FCP and consuming unnecessary mobile bandwidth.
  2. Continuous `requestAnimationFrame` ticking in `PublicTourPlayer` caused continuous idle CPU churn on mobile and laptops even when the viewer was stationary.
  3. Modern discovery platforms (Google, Bing, Perplexity, ChatGPT Search, Claude, Gemini, Applebot) required structured `HowTo` schemas with step positions, canonical tags, OpenSearch autocompletion, RSS feeds, static prerendered HTML fallbacks, and `llms.txt` protocol documentation.
  4. Relative asset URLs in captured DOM snapshots were being resolved against `window.location.origin` rather than `document.baseURI` or `window.location.href`, causing broken images in subdirectories.
  5. IndexNow only de-indexed `/view/:id`, missing custom vanity slugs.
* **Decision**:
  1. **Zero-Firebase Public Runtime**: Isolated Firebase Auth and RBAC strictly behind `packages/client/src/components/admin/AdminAuthLayout.tsx`. Created `packages/client/src/services/publicTourService.ts` using zero-dependency native `fetch()` for public catalog, manifest, and DOM snapshot consumption.
  2. **0% Idle CPU & Event-Driven Rehydration**: Eliminated unbounded rAF ticking in `PublicTourPlayer` in favor of passive `scroll` and `resize` listeners on `iframe.contentWindow`. Added dual-window keyboard navigation (`window` and `iframe.contentWindow`), touch swipe navigation, and predictive idle next-step prefetching (`fetch(..., { priority: 'low' })`).
  3. **Omnipresent AI & Search Discovery**: Built `/llms.txt`, `/llms-full.txt`, comprehensive `/robots.txt`, `/opensearch.xml`, `/manifest.webmanifest`, dynamic `/sitemap.xml` with Google image extensions, and RSS 2.0 `/feed.xml`.
  4. **Dynamic Schema & Static Prerendering**: Injected Schema.org `HowTo`, `BreadcrumbList`, and `SpeakableSpecification` in `seo.ts`. Built `scripts/generate-sitemap.js` and `scripts/prerender-guides.js` to compile static `dist/:slug/index.html` and `dist/view/:slug/index.html` with full semantic fallbacks for instant social crawlers (WhatsApp, LinkedIn) and zero-JS search bots.
  5. **Snapshot Resolution & IndexNow Hardening**: Fixed DOM serializer relative URL resolution. Hardened Cloud Functions `publishTourManifest` and `unpublishTourManifest` to submit both vanity slugs and canonical URLs to IndexNow.
* **Consequence**: Sub-300ms First Contentful Paint, 0% idle CPU burn, complete top-tier SEO/GEO/AEO/AIO discoverability, and zero Firebase bundle tax on public users.

---

## ADR-011: Durable Delete Tombstones & No Auto-Resync on Dashboard Merge
* **Status**: Accepted & Active
* **Context**: Deleted Studio guides reappeared on localhost after re-login. Root cause was a race: `deleteTourAssets` removed the Firestore doc, then `onSnapshot` → `mergeLocalDemos` still saw the guide in `localStorage` and auto-`setDoc`’d it back before local wipe/tombstone. Tombstones lived only in `sessionStorage`, so they vanished on a new login session and could not hide already-resurrected cloud docs.
* **Decision**:
  1. Apply durable tombstones in `localStorage` (`navigate_deleted_demos_tombstones`) at the *start* of `deleteDemo`, clear them only if Edge/Firestore wipe fails.
  2. Remove auto-`setDoc` from `mergeLocalDemos`; local-only drafts may still appear in the dashboard but never silently re-upload.
  3. Keep filtering subscribed Firestore results through `isDemoDeleted`.
* **Consequence**: Deletes stay deleted across tabs and re-login; dashboard merge cannot resurrect cloud documents from leftover local caches.

---

## ADR-012: Bounded-Parallel Publish Snapshot Uploads (Correctness-First)
* **Status**: Accepted & Active
* **Context**: Publish wall-clock time was dominated by sequential per-step `getPresignedUploadUrl` + R2 PUT loops. Parallelism must not reorder viewer steps or silently publish broken snapshot URLs.
* **Decision**:
  1. `getDemo` / `getSteps` pick the freshest local vs Firestore draft; `orderStepsWithOrphans` never drops steps missing from `stepOrder`.
  2. Build and freeze `orderedSteps` / `stepManifests` *before* parallel I/O; concurrency **3**; results by input index; R2 keys per-`stepId`.
  3. Fail closed on any missing snapshot, broken `jumpToStep` targets, or steps not on Edge/callable; CF verifies via callable upload, Firestore/Storage fallback, or `HeadObject` before rewriting URLs.
  4. Catalog sync retries 3×; soft `catalogSynced:false` lets the client `catalogOnly`-retry instead of lying that publish failed while the tour is live.
  5. Studio `executePublish` re-saves (including active canvas snapshot) at confirm time; progress text reflects load vs upload phases.
* **Consequence**: Parallel publish stays fast without sacrificing draft freshness, step sequence, or Edge snapshot integrity.

---

## ADR-013: Localhost Must Not Mutate Live Edge Without Explicit Opt-In
* **Status**: Accepted & Active
* **Context**: `npm run dev` on localhost uses bundled production Firebase (`rsanavigate`) and R2 (`nav.rsamdio.org`). Studio Save writes production Firestore drafts; Publish / Unpublish / Delete / catalog-only sync rewrite the live CDN that `/view/:id` and the public directory consume. Running a local server while signed into the same Google account therefore can silently overwrite live walkthroughs — distinct from Netlify SPA deploys.
* **Decision**:
  1. `assertEdgeWriteAllowed` in `envGuard.ts` blocks `publishDemo`, `unpublishDemo`, `deleteDemo`, and published catalog sync when hostname is localhost/127.0.0.1 and the backend is production, unless `VITE_ALLOW_PROD_WRITES=true`.
  2. Studio + Dashboard show a persistent risk banner on that configuration.
  3. Firestore draft saves remain allowed for local iteration; authors should publish from `https://navigate.rsamdio.org` (or opt in deliberately).
* **Consequence**: Accidental localhost sessions cannot clobber live Edge manifests/catalog; intentional prod writes from local require an explicit env flag.

---

## ADR-014: Cloud Step Membership Beats Stale Localhost Caches
* **Status**: Accepted & Active
* **Context**: After deleting steps on production Studio, localhost still showed ~38 steps. Root chain: (1) `getSteps` union-merged localStorage/IDB step IDs missing from Firestore (resurrection); (2) `mirrorDraftToLocalCache` always set `updatedAt: Date.now()`, making the bloated local draft look fresher forever; (3) Studio load “auto-repaired” `stepOrder` to match the bloated list and `updateDemo`’d Firestore; (4) missing snapshots fuzzy-matched on `demoId` or borrowed `steps[0]` HTML so new steps showed the first screen.
* **Decision**:
  1. When Firestore `getDocs` succeeds, local/IDB may only upgrade **content** for IDs that still exist in Firestore — never insert local-only IDs. Local full-list authority remains for genuinely newer local drafts, except local-only IDs whose own `updatedAt` is older than the cloud demo (stale deletes).
  2. `mirrorDraftToLocalCache` preserves the demo’s `updatedAt` (no artificial bump) and replaces the full local/IDB step list (prune).
  3. Studio load never `updateDemo`s stepOrder expansion; it prunes mirrors in memory only.
  4. Snapshot resolve requires stepId for IDB fallback; canvas self-heal uses a blank starter, never another step’s DOM.
* **Consequence**: Localhost reflects cloud deletes; new steps no longer inherit step‑1 HTML via fuzzy/borrow paths.


