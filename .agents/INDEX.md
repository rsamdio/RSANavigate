# NAVIGATE Codebase Index & Symbol Map

This index provides a fast, authoritative lookup map for all modules, services, pages, utilities, components, scripts, rules, and configurations across the monorepo to eliminate exploratory search overhead and prevent index drift.

---

## 1. `packages/common` (Shared Core Engine)
* [`package.json`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/common/package.json): Common package manifest defining `@serverless-tour/common` module exports and dependencies.
* [`tsconfig.json`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/common/tsconfig.json): TypeScript configuration for building common types and DOM utilities.
* [`src/index.ts`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/common/src/index.ts): Main export file for the shared package exposing the types, DOM selector, DOM serializer, DOM rehydrator, and R2 client.
* [`src/types/demo.ts`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/common/src/types/demo.ts): Core TypeScript definitions and schemas (`DemoDocument`, `StepDocument`, `TourManifest`, `StepManifest`, `GlobalStepSettings`, `TooltipDefaults`, `BeaconDefaults`, `ModalDefaults`, `DOMModification`, `StepAction`, `InputAction`, `BeaconConfig`, `FirebaseConfig`, `R2Config`, `UserRole`, `CreatorProfile`).
* [`src/types/snapshot.ts`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/common/src/types/snapshot.ts): DOM Snapshot schema representing captured page states (`DOMSnapshot`, `ClickedElementInfo`, `RehydrationOptions`, `CaptureOptions`).
* [`src/types/extensionMessages.ts`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/common/src/types/extensionMessages.ts): Shared Studio↔extension message type constants (`STUDIO_BRIDGE_MESSAGES` for window.postMessage, `EXTENSION_RUNTIME_MESSAGES` for chrome.runtime), `EXTENSION_PROTOCOL_VERSION`, and `RECORDED_TOUR_PRUNE_GRACE_MS`.
* [`src/constants/appConfig.ts`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/common/src/constants/appConfig.ts): Static client-side production config values for Firebase Auth/Firestore, Cloudflare R2 bucket configurations, Google Analytics measurement ID (`APP_GA_MEASUREMENT_ID`), and IndexNow credentials (`APP_INDEXNOW_CONFIG`).
* [`src/dom/serializer.ts`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/common/src/dom/serializer.ts): Captured step DOM serialization and sanitization utility (`generateCssSelector`, `generateXPath`, `getElementCoordinates`, `collectDocumentStyles`, `serializeDOM`, `captureDOMSnapshot`). Inlines WebP-scaled images and canvas states while scrubbing scripts/CSP tags. Form vs image pairing uses separate attrs (`data-navigate-cap-input` / `data-navigate-cap-img`) so password scrub cannot collide with image inlining.
* [`src/dom/rehydrator.ts`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/common/src/dom/rehydrator.ts): Sandboxed iframe rehydration engine (`rehydrateIframeSnapshot`, `applyDOMModifications`, `simulateTypingInElement`, `findElementInSnapshot` with Euclidean closest-coordinate disambiguation, `computeTooltipPosition` with bidirectional `ObstacleRect` avoidance, `computeBeaconPosition`, `computeCardEdgePoint`). Translates static snapshots back to live, interactive pages without script execution traps.
* [`src/dom/stepMarkdown.ts`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/common/src/dom/stepMarkdown.ts): Escape-first Markdown subset renderer for step descriptions (`renderStepMarkdown`, `renderStepMarkdownInline`) supporting bold, italic, `==highlight==`, bullets, and numbered lists for Studio canvas and public player.
* [`src/storage/r2Fetch.ts`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/common/src/storage/r2Fetch.ts): Browser-safe R2/CDN fetch helpers (`fetchManifestFromR2`, `fetchSnapshotFromR2`) with zero credentials.
* [`src/storage/r2Client.ts`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/common/src/storage/r2Client.ts): Server-only S3-compatible R2 upload helpers (`createR2Client`, `uploadDOMSnapshotToR2`, `uploadManifestToR2`). Must not be imported by client or extension.
* [`src/types/extensionMessages.ts`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/common/src/types/extensionMessages.ts): Shared Studio↔extension `postMessage` / `chrome.runtime` message type constants and prune grace settings.

---

## 2. `packages/client` (React + Vite Web App)
### Configuration & Initialization
* [`package.json`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/client/package.json): Client package manifest declaring React 19, Lucide icons, Firebase SDK, and build toolchain.
* [`tsconfig.json`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/client/tsconfig.json): TypeScript compilation target configuration for Vite.
* [`vite.config.ts`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/client/vite.config.ts): Vite build config for the client application.
* [`tailwind.config.js`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/client/tailwind.config.js): Tailwind CSS design system tokens matching RSA Navy (`#0c3c60`) and slate palette.
* [`postcss.config.js`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/client/postcss.config.js): PostCSS pipeline configuration for Tailwind and Autoprefixer.
* [`index.html`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/client/index.html): HTML5 entry document with preloaded fonts, Google Analytics 4 (`G-QZDYH5YMXH`), SEO meta tags, and root container `#root`.
* [`public/_headers`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/client/public/_headers): Edge caching and CSP header rules for Netlify CDN (immutable bundles, fresh HTML, and cached discovery specs).
* [`public/e4b54e7e62a343df89961d1ea009e530.txt`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/client/public/e4b54e7e62a343df89961d1ea009e530.txt): IndexNow domain ownership verification key file for search engine push indexing.
* [`public/robots.txt`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/client/public/robots.txt): Search engine crawler instructions welcoming standard crawlers and modern AI agents (Perplexity, ChatGPT, Claude, Applebot) with sitemap and feed pointers.
* [`public/sitemap.xml`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/client/public/sitemap.xml): Dynamic XML sitemap listing canonical routes and guide walkthroughs with Google Image extensions.
* [`public/feed.xml`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/client/public/feed.xml): RSS 2.0 syndicated feed for search aggregators, RSS readers, and content distributors.
* [`public/opensearch.xml`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/client/public/opensearch.xml): OpenSearch 1.1 specification enabling browser address-bar search integration and autocompletion.
* [`public/manifest.webmanifest`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/client/public/manifest.webmanifest): Progressive Web App manifest defining standalone app behavior, icons (`icon-192.png`, `icon-512.png`), and theme color for mobile installations.
* [`public/icon-192.png`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/client/public/icon-192.png) / [`public/icon-512.png`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/client/public/icon-512.png): Correctly sized PWA icons (favicon.webp is 100x100 and must not be declared as 192/512).
* [`public/llms.txt`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/client/public/llms.txt): LLM discovery index following the llmstxt.org specification for AI search engines.
* [`public/llms-full.txt`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/client/public/llms-full.txt): Comprehensive AI context document detailing organization background, portal capabilities, guide schemas, and FAQs.
* [`src/main.tsx`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/client/src/main.tsx): Entry point rendering the React application root.
* [`src/index.css`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/client/src/index.css): Core global styling, Tailwind directives, glassmorphic card utilities, and animation keyframes.
* [`src/vite-env.d.ts`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/client/src/vite-env.d.ts): TypeScript environment definitions for Vite client assets.

### Pages & Router
* [`src/App.tsx`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/client/src/App.tsx): Main application router and shell with Google Analytics 4 SPA route tracker (`AnalyticsTracker`) declaring routes for the landing page, preview player, auth pages, and editor:
  * `/` -> `PublicLandingPage`
  * `/view/:demoId` -> `PublicTourPlayer`
  * `/admin` -> `Dashboard` (Admin)
  * `/admin/login` -> `AdminAuthPage`
  * `/admin/editor/:demoId` -> `StudioEditor`
  * `/privacy` -> `PrivacyPolicyPage`
  * `/terms` -> `TermsPage`
* [`src/pages/PublicLandingPage.tsx`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/client/src/pages/PublicLandingPage.tsx): Public NAVIGATE guide directory: brand-first hero, searchable tagged library, featured start-here strip, cover-image cards when available, and RSA MDIO footer links.
* [`src/pages/AdminAuthPage.tsx`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/client/src/pages/AdminAuthPage.tsx): Dedicated creator and super admin authentication interface with Google Sign-In and access request flows.
* [`src/pages/PrivacyPolicyPage.tsx`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/client/src/pages/PrivacyPolicyPage.tsx): Static privacy disclosure outlining extension DOM capturing privacy policies and data protection commitments.
* [`src/pages/TermsPage.tsx`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/client/src/pages/TermsPage.tsx): Static terms of service outlining walkthrough usage terms and content guidelines.

### Core Component Packages
* [`src/components/player/PublicTourPlayer.tsx`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/client/src/components/player/PublicTourPlayer.tsx): Full-bleed tour playback view consuming static JSON manifests from CDN ($0.00 database cost). Manages interactive iframe rehydration, spotlights, typing simulation, audio narration, sticky tracking, and theme-adaptive modal styling. `?preview=true` shows a Preview badge and routes the top-left back / completion exit to `/admin/editor/:demoId` instead of the public home.
* [`src/components/studio/StudioEditor.tsx`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/client/src/components/studio/StudioEditor.tsx): 3-pane walkthrough editor (Timeline panel with automatic step re-sequencing, Sandboxed Canvas editor with semantic element picking, self-healing snapshot recovery, DOM privacy masking, debounced manual save, Test Player loading feedback, dynamic publish confirmation dialog with custom slug shortcuts and live validation badges, guide unpublishing, Advanced tab with Simulated Input Typing form & canvas test trigger + Audio Narration controls, 2-tab Guide Settings modal with element-specific defaults configurator [Tooltip/Beacon/Modal], custom hex brand color picker, 1-click bulk step styling application, and theme-adaptive modal card mode). Click-to-add / Add Step insert immediately after the active step (same as duplicate); `stepMutationStatus` shows spinner banners and disables add/duplicate while snapshot clone + persist run. Publish flushes active canvas snapshot + full draft on confirm (`executePublish` re-saves); save errors surface and block opening the publish modal.
* [`src/components/dashboard/Dashboard.tsx`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/client/src/components/dashboard/Dashboard.tsx): Admin guide manager panel containing guide status updates, search, filters, extension trigger bridges, and walkthrough cloning utilities.
* [`src/components/admin/AdminAuthLayout.tsx`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/client/src/components/admin/AdminAuthLayout.tsx): Lazy-loaded admin boundary isolating Firebase Auth and RBAC listener strictly under `/admin/*`, preventing heavy auth bundle downloads on public routes.
* [`src/components/admin/AdminProtectedRoute.tsx`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/client/src/components/admin/AdminProtectedRoute.tsx): RBAC protective router component routing based on User Roles (Super Admin, Creator, Pending, Unauthorized).
* [`src/components/admin/AdminUserManagementModal.tsx`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/client/src/components/admin/AdminUserManagementModal.tsx): Super Admin modal for managing creator signups, approvals, role promotions, and revoking permissions.

### Shared Common UI Components
* [`src/components/common/ErrorBoundary.tsx`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/client/src/components/common/ErrorBoundary.tsx): Production-grade React error boundary with branded RSA Navy recovery card and reset action.
* [`src/components/common/Navbar.tsx`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/client/src/components/common/Navbar.tsx): Main application header containing RSA MDIO branding, public showcase links, extension download button, and user authentication dropdown selectors.
* [`src/components/common/AuthModal.tsx`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/client/src/components/common/AuthModal.tsx): Google OAuth authentication sign-in popup.
* [`src/components/common/LogoutConfirmModal.tsx`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/client/src/components/common/LogoutConfirmModal.tsx): Double-confirmation dialog preventing accidental sign-outs and guarding unsaved walkthrough changes.
* [`src/components/common/ConfigModal.tsx`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/client/src/components/common/ConfigModal.tsx): Settings overlay allowing real-time workspace overrides for Firebase and Cloudflare R2 configurations.
* [`src/components/common/LabelInput.tsx`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/client/src/components/common/LabelInput.tsx): Unified, accessible form input component with custom label and error states.
* [`src/components/common/CustomSelect.tsx`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/client/src/components/common/CustomSelect.tsx): Custom styled accessibility-compliant dropdown selector.

### Services & Data
* [`src/services/publicTourService.ts`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/client/src/services/publicTourService.ts): Zero-database, zero-Firebase public data fetching service using native fetch to stream catalog, manifest, and snapshot assets directly from Cloudflare R2 CDN. Preview prefers live draft steps over cached manifests; public playback never rebuilds drafts after unpublish/404; catalog has no authoring-localStorage fallback; `getDOMSnapshot` is IndexedDB-first for `local://` draft URLs (Test Player) and only treats primary published HTTP 404 as authoritative (speculative R2 misses no longer block IDB).
* [`src/services/firebase.ts`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/client/src/services/firebase.ts): Firebase initialization module. Handles authentication listeners, Firestore data access, and callable Cloud Function references (`callGetPresignedUploadUrl`, `callPublishTourManifest`, `callUnpublishTourManifest`, `callDeleteTourAssets`, `callSetUserRole`, `callVerifyAuthorizedCreator`).
* [`src/services/indexedDbService.ts`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/client/src/services/indexedDbService.ts): Offline-first database service using client IndexedDB for local persistence of large drafts and captured DOM snapshots (`saveIdbSnapshot`, `getIdbSnapshot`, `getIdbSnapshotAny`, `findMatchingIdbSnapshot`, `getAllIdbSnapshotsForDemo`, `saveIdbDraft`, `getIdbDraft`, `deleteIdbDraft`, `deleteIdbSnapshotsForDemo`).
* [`src/services/demoService.ts`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/client/src/services/demoService.ts): Persistence orchestrator between Remote Cloud Functions, Cloud Firestore, and Local IndexedDB fallbacks (`saveDraft`, `publishTour`, `unpublishDemo`, `deleteDemo`, `duplicateDemo`, `saveDemoAndStepsBatch`, `mirrorDraftToLocalCache`, `validateSlug`, `generateSlugFromTitle`, `RESERVED_SLUGS`, `fetchPublicManifest`, `extractSnapshotCandidateKeys`, `createDefaultBlankSnapshot`). `mirrorDraftToLocalCache` upserts demos+steps into localStorage so Test Player `?preview=true` works for Firestore-loaded / never-saved drafts. `deleteDemo` fail-closes if `deleteTourAssets` does not succeed (keeps ownership for retry); durable `localStorage` tombstones (`isDemoDeleted` / `markDemoDeleted`) applied *before* Edge wipe so `mergeLocalDemos` cannot race-resurrect; `mergeLocalDemos` never auto-`setDoc`s local drafts to Firestore; `getDemo`/`getSteps` prefer the freshest local vs Firestore draft and append `stepOrder` orphans; `saveDOMSnapshot` always returns `local://` after IndexedDB write and syncs Firestore/R2 in the background (so Test Player never blocks on R2 `ERR_EMPTY_RESPONSE`); `publishDemo` fail-closes on any missing snapshot or broken `jumpToStep`, uploads with concurrency 3, retries `catalogOnly` when `catalogSynced:false`; caches Edge-rewritten manifests with versioned snapshot URLs.
* [`src/services/configService.ts`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/client/src/services/configService.ts): LocalStorage infrastructure configuration reader and offline simulator.
* [`src/sampleData/defaultDemos.ts`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/client/src/sampleData/defaultDemos.ts): Static sample walkthrough metadata and starter guide structures.

### Utilities
* [`src/utils/imageUtils.ts`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/client/src/utils/imageUtils.ts): Canvas-driven image compression helper converting custom uploads to lightweight WebP files before CDN storage upload (`convertImageToWebP`, `uploadCoverImage`).
* [`src/utils/seo.ts`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/client/src/utils/seo.ts): Dynamic Search and Open Graph metadata parser for managing HTML headers on the fly (`updatePageMetadata`, `resetToDefaultMetadata`).
* [`src/utils/stepChrome.ts`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/client/src/utils/stepChrome.ts): Shared Studio/player class helpers for callout CTA row layout (`stepCtaRowClass`) and title/description alignment (`stepTextAlignClass`).

---

## 3. `packages/functions` (Firebase Cloud Functions)
* [`package.json`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/functions/package.json): Functions manifest declaring `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`, `firebase-admin`, and `firebase-functions`.
* [`tsconfig.json`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/functions/tsconfig.json): TypeScript compiler configuration for Cloud Functions (Node.js 22 runtime via `package.json` engines).
* [`.env`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/functions/.env): Server-side environment variables storing Cloudflare R2 bucket credentials (`R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `R2_PUBLIC_URL`).
* [`src/index.ts`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/functions/src/index.ts): Main Cloud Functions entry point declaring backend endpoints. `assertDemoAccess` denies missing/empty `authorId` for non-super-admins. Catalog sync is fail-closed on publish/unpublish/delete.
  * `getPresignedUploadUrl`: Issues secure, short-lived Cloudflare R2 S3 pre-signed PUT URLs and returns matching `cacheControl`/`contentType` for the client PUT. R2 S3 client disables AWS flexible checksums that break R2 PUTs.
  * `publishTourManifest`: Edge deployment orchestrator (540s / 1GiB). Prefers snapshots already on R2 via client presign; verifies each step via callable body, Firestore/Storage fallback, or R2 `HeadObject` before rewriting URLs (fail-closed on holes); aligns Firestore `stepOrder` to manifest; catalog sync retries 3× and returns `catalogSynced` for client recovery; IndexNow.
  * `unpublishTourManifest`: Unpublishes walkthrough from Edge CDN by wiping the full `demos/{id}/` R2 prefix (manifest + snapshots + cover), sets `isPublished: false`, re-syncs catalog.json, and pushes de-indexing notice to IndexNow.
  * `deleteTourAssets`: Full cascading deletion; R2 wipe is fail-closed (does not drop Firestore if Edge delete fails). Then Storage drafts, Firestore, catalog sync, IndexNow.
  * `setUserRole`: Super Admin RBAC role updater.

---

## 4. `packages/ext-tour` (Chrome Extension MV3)
### Configuration & Layout
* [`package.json`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/ext-tour/package.json): Extension package manifest for building background worker, content script, and popup.
* [`tsconfig.json`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/ext-tour/tsconfig.json): TypeScript compilation config for Chrome Extensions.
* [`vite.config.ts`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/ext-tour/vite.config.ts): Multi-entry Vite build for popup + ESM service worker, plus a post-bundle IIFE build of `contentScript.js` (classic MV3 content scripts cannot load shared ESM chunks).
* [`manifest.json`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/ext-tour/manifest.json): Chrome Manifest V3 descriptor declaring host permissions (`activeTab`, `storage`, `unlimitedStorage`), background service worker, and popup.
* [`public/manifest.json`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/ext-tour/public/manifest.json): Static extension manifest bundled into extension distribution. `externally_connectable` limited to localhost + `*.rsamdio.org` (no wildcard Netlify).
* [`popup.html`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/ext-tour/popup.html): HTML container for the extension toolbar popup interface.
* [`tailwind.config.js`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/ext-tour/tailwind.config.js): Tailwind styling token configuration for extension popup UI.
* [`postcss.config.js`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/ext-tour/postcss.config.js): PostCSS pipeline for extension CSS processing.
* [`src/vite-env.d.ts`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/ext-tour/src/vite-env.d.ts): Extension TypeScript build context and Chrome API definitions.

### Popup UI
* [`src/popup/main.tsx`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/ext-tour/src/popup/main.tsx): React root mounting the extension popup.
* [`src/popup/Popup.tsx`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/ext-tour/src/popup/Popup.tsx): User interface offering recording status toggles, step counter, captured step list, and export-to-studio actions. Live Studio discovery is limited to `/admin` tabs on localhost/`*.rsamdio.org` (no Netlify wildcard).
* [`src/popup/index.css`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/ext-tour/src/popup/index.css): Extension popup stylesheet with compact utility classes and font declarations.

### Background & Content Engine
* [`src/content/recorder.ts`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/ext-tour/src/content/recorder.ts): DOM content recorder injected into host tabs. Captures page states, serialized stylesheets, element coordinates, CSS selectors, click events, and forwards them to the extension runtime. Suppresses recording widgets on studio routes (`/admin`, `/auth`, `/studio`). The Studio `window.postMessage` bridge is only active on allowed hosts **and** `/admin|/auth|/studio` paths (not public player/vanity URLs), requires `event.source === window` and same origin, and replies to `window.location.origin`. Uses shared constants from `extensionMessages.ts`.
* [`src/background/serviceWorker.ts`](file:///Users/zeospec/Dev/Code/RSANavigate/packages/ext-tour/src/background/serviceWorker.ts): Service worker controller managing extension messaging ports, recording state persistence, tab captures, and redirection hooks to NAVIGATE Studio across localhost, 127.0.0.1, and `*.rsamdio.org` Studio `/admin` tabs only (never arbitrary localhost/player tabs). Recorded-tour pruning is conservative (explicit non-empty Studio allowlist only; never active/<15 min/non-ghost `demo_rec_` tours). `STOP_RECORDING` responds with `openedStudio`/`studioTabId` so the popup does not open a second tab. Extension→Studio import preserves existing non-placeholder `authorId`.

---

## 5. Root Infrastructure, Security Rules & Scripts
### Security Rules & Deployment Configs
* [`firestore.rules`](file:///Users/zeospec/Dev/Code/RSANavigate/firestore.rules): Firestore RBAC security rules (Public read for published guides, verified creator draft permissions, and super admin full control).
* [`storage.rules`](file:///Users/zeospec/Dev/Code/RSANavigate/storage.rules): Firebase Storage security rules for draft media uploads. `drafts/{demoId}/**` is owner-scoped via Firestore `demos/{demoId}.authorId` (super_admin bypass; create-time allowed when the demo doc does not exist yet; legacy placeholder authorIds `creator` / `local_creator` / `author_admin_local` treated as unclaimed).
* [`netlify.toml`](file:///Users/zeospec/Dev/Code/RSANavigate/netlify.toml): Netlify build configuration specifying publish directory, build command, SPA fallback redirects, and asset caching headers.
* [`firebase.json`](file:///Users/zeospec/Dev/Code/RSANavigate/firebase.json): Firebase project mapping connecting Firestore rules, Storage rules, and Functions configuration.
* [`.firebaserc`](file:///Users/zeospec/Dev/Code/RSANavigate/.firebaserc): Firebase project alias configuration mapping to `rotaract-south-asia-mdio`.
* [`firebase-storage-cors.json`](file:///Users/zeospec/Dev/Code/RSANavigate/firebase-storage-cors.json): CORS configuration definition for Firebase Storage.
* [`r2-cors.json`](file:///Users/zeospec/Dev/Code/RSANavigate/r2-cors.json): Cloudflare R2 bucket CORS configuration allowing pre-signed PUT uploads from client domains.
* [`tsconfig.base.json`](file:///Users/zeospec/Dev/Code/RSANavigate/tsconfig.base.json): Monorepo root TypeScript configuration base.
* [`package.json`](file:///Users/zeospec/Dev/Code/RSANavigate/package.json): Root monorepo workspace scripts orchestrating development, packaging, building, and harness verification.

### Automation & Verification Scripts
* [`scripts/submit-indexnow.js`](file:///Users/zeospec/Dev/Code/RSANavigate/scripts/submit-indexnow.js): Search engine push engine for the IndexNow protocol (Microsoft Bing, Yandex, Seznam.cz, Naver, Yep) supporting dynamic Edge catalog discovery, single URL submission, and Netlify CI production build hooks.
* [`scripts/generate-sitemap.js`](file:///Users/zeospec/Dev/Code/RSANavigate/scripts/generate-sitemap.js): Dynamic sitemap and RSS 2.0 feed generator compiling `sitemap.xml` with Google image extensions and `feed.xml` directly from Cloudflare R2 catalog data.
* [`scripts/prerender-guides.js`](file:///Users/zeospec/Dev/Code/RSANavigate/scripts/prerender-guides.js): Static HTML prerendering engine generating static `/dist/:slug/index.html` and `/dist/view/:slug/index.html` shells with HowTo JSON-LD and zero-JS semantic fallbacks for instant social crawlers and search indexers.
* [`scripts/harness-verify.js`](file:///Users/zeospec/Dev/Code/RSANavigate/scripts/harness-verify.js): Agent harness verification and drift detection engine checking TypeScript builds, client secret isolation, and complete `.agents/INDEX.md` synchronization.
* [`scripts/package-extension.js`](file:///Users/zeospec/Dev/Code/RSANavigate/scripts/package-extension.js): Extension packaging script compiling `packages/ext-tour` and creating 1-click downloadable `navigate-recorder-extension.zip` in `packages/client/public`.
* [`scripts/generate-icons.js`](file:///Users/zeospec/Dev/Code/RSANavigate/scripts/generate-icons.js): Icon generator script creating extension icons and PNG/WebP assets from SVG vector masters.

---

## 6. Agent Harness, Rules & Memory Registry
### Invariant Rules
* [`AGENTS.md`](file:///Users/zeospec/Dev/Code/RSANavigate/AGENTS.md): Primary Agent Workspace Controller defining package boundaries, operational invariants, sub-agents, and verification rules.
* [`.agents/rules/index-maintenance.md`](file:///Users/zeospec/Dev/Code/RSANavigate/.agents/rules/index-maintenance.md): Mandatory rule requiring complete, zero-drift synchronization of `.agents/INDEX.md` on every file/code structure modification and build.
* [`.agents/rules/architecture-invariants.md`](file:///Users/zeospec/Dev/Code/RSANavigate/.agents/rules/architecture-invariants.md): Core architectural invariants (Zero-database public playback, server-side secret isolation, free-tier discipline, DOM privacy integrity, and index sync).
* [`.agents/rules/code-style.md`](file:///Users/zeospec/Dev/Code/RSANavigate/.agents/rules/code-style.md): Styling and code conventions (RSA Navy `#0c3c60` palette, Tailwind 4, TypeScript strictness).

### Specialized Sub-Agent Personas
* [`.agents/agents/guide-architect.md`](file:///Users/zeospec/Dev/Code/RSANavigate/.agents/agents/guide-architect.md): Canvas UX, sandboxed DOM iframe mutation, typing simulator, and 60fps tooltip positioning.
* [`.agents/agents/edge-ops.md`](file:///Users/zeospec/Dev/Code/RSANavigate/.agents/agents/edge-ops.md): Cloudflare R2 Edge manifests, S3 pre-signed upload URLs, and Firebase Cloud Functions.
* [`.agents/agents/extension-eng.md`](file:///Users/zeospec/Dev/Code/RSANavigate/.agents/agents/extension-eng.md): MV3 Chrome Extension recorder, DOM capture serialization, and Studio communication.
* [`.agents/agents/security-guard.md`](file:///Users/zeospec/Dev/Code/RSANavigate/.agents/agents/security-guard.md): Auth tokens, RBAC roles, Firestore security rules, and client secret leak scans.

### Specialized Workspace Skills
* [`.agents/skills/guide-authoring/SKILL.md`](file:///Users/zeospec/Dev/Code/RSANavigate/.agents/skills/guide-authoring/SKILL.md): Studio canvas, DOM privacy redaction/blurring, simulated typing, branching, audio narration.
* [`.agents/skills/edge-deployment/SKILL.md`](file:///Users/zeospec/Dev/Code/RSANavigate/.agents/skills/edge-deployment/SKILL.md): Cloudflare R2 static manifest compilation, Firebase Functions deployment, Netlify CI/CD.
* [`.agents/skills/extension-dev/SKILL.md`](file:///Users/zeospec/Dev/Code/RSANavigate/.agents/skills/extension-dev/SKILL.md): Chrome Extension MV3 recorder, event capturing, and Studio communication.
* [`.agents/skills/security-rbac/SKILL.md`](file:///Users/zeospec/Dev/Code/RSANavigate/.agents/skills/security-rbac/SKILL.md): Firebase Auth tokens, Firestore security rules, creator review workflows.

### Architectural Decisions & Memory
* [`.agents/memory/decisions.md`](file:///Users/zeospec/Dev/Code/RSANavigate/.agents/memory/decisions.md): Preserved Architectural Decision Records (ADRs 001-010) preventing historical regression.
* [`.agents/memory/plans/2026-12-07-critical-experience-hardening.md`](file:///Users/zeospec/Dev/Code/RSANavigate/.agents/memory/plans/2026-12-07-critical-experience-hardening.md): Phased implementation plan for critical trust/safety fixes, authoring-loop integrity, playback polish, and structural upgrades (Waves 0–3).
