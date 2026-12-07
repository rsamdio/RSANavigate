# Critical Experience Hardening Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the security/privacy holes, restore a trustworthy author→test→publish→play loop, and ship the remaining experience gaps so creators and public viewers get a complete, reliable NAVIGATE journey.

**Architecture:** Keep ADR-001/002/010 intact: public playback stays R2-only; Firebase stays behind `/admin/*`; R2 write secrets stay server-side. Fix client fallbacks that violate those ADRs, then tighten RBAC/ownership, then polish the authoring and playback loops that currently feel broken (Test Player, unpublish, defaults, extension handoff).

**Tech Stack:** React 19 + Vite (client), `@serverless-tour/common` DOM engine, Firebase Auth/Firestore/Functions/Storage, Cloudflare R2, Chrome Extension MV3.

**Source of truth:** Deep review brief (2026-12-07), ADRs 001–010, `.agents/INDEX.md`.

## Global Constraints

- Never add Firestore/Firebase imports to public routes (`PublicTourPlayer`, `PublicLandingPage`, `publicTourService`).
- Never bundle `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` into client or extension.
- Never mutate a step’s permanent `snapshotUrl` with in-memory fallback snapshots (ADR-006).
- Update `.agents/INDEX.md` in the same turn as any structural file change.
- Do not `git commit`, `git push`, or deploy unless the user explicitly asks.
- Prefer small, independently verifiable PRs / task batches over a single mega-diff.

## Success definition (comprehensive experience)

A creator can: create → record/import → edit (privacy + defaults) → Test Player (real steps) → publish → public play → unpublish (actually offline) → delete (zero orphans) — without secret leaks, ownership theft, or silent data loss.

A public viewer gets: fast R2 playback, correct defaults/styling, working audio/keyboard/swipe, privacy mods applied, no draft leakage.

---

## File map (primary touch surfaces)

| Area | Files |
|---|---|
| Secrets / config | `packages/client/src/services/configService.ts`, `ConfigModal.tsx`, `demoService.ts`, `packages/common/src/storage/r2Client.ts`, `packages/common/src/types/demo.ts` (`R2Config`), `packages/ext-tour/src/background/serviceWorker.ts` |
| Capture privacy | `packages/common/src/dom/serializer.ts` |
| Storage / RBAC | `storage.rules`, `firestore.rules`, `packages/functions/src/index.ts`, `StudioEditor.tsx` (`loadData`), `demoService.ts` (`subscribeDemos`) |
| Preview / player | `packages/client/src/services/publicTourService.ts`, `PublicTourPlayer.tsx`, `demoService.ts` (`publishDemo` flattening) |
| Publish lifecycle | `demoService.ts` (`unpublishDemo`, `deleteDemo`, `publishDemo`), functions `unpublishTourManifest` / `deleteTourAssets` / `syncCatalogToR2` |
| Extension bridge | `packages/ext-tour/src/content/recorder.ts`, `serviceWorker.ts`, `Popup.tsx`, Studio `handleWindowMessage` |
| Headers | `packages/client/public/_headers`, `netlify.toml` |

---

## Wave 0 — Trust & Safety (ship first)

### Task 0.1: Restore server-only R2 writes (ADR-002)

**Why:** Client can read `VITE_R2_SECRET_ACCESS_KEY` and call `uploadDOMSnapshotToR2` directly — secret isolation is broken.

**Files:**
- Modify: `packages/client/src/services/configService.ts`
- Modify: `packages/client/src/components/common/ConfigModal.tsx`
- Modify: `packages/client/src/services/demoService.ts` (remove direct upload fallbacks; keep `callGetPresignedUploadUrl` / publish callable only)
- Modify: `packages/common/src/types/demo.ts` — split public vs secret R2 config types
- Modify: `packages/ext-tour/src/background/serviceWorker.ts` — remove dead R2 upload path / secret imports
- Modify: `scripts/harness-verify.js` — expand secret scan beyond the single literal `R2_SECRET_ACCESS_KEY` string; do **not** exempt `configService.ts` for secret env names

**Produces:**
- `getR2Config()` returns only `{ publicUrl, bucketName }` (public)
- Snapshot/manifest uploads succeed only via Cloud Functions (presign PUT or `publishTourManifest`)
- `npm run verify` fails if `VITE_R2_SECRET`, `secretAccessKey`, or `R2_SECRET_ACCESS_KEY` appear under `packages/client/src` or `packages/ext-tour/src`

- [ ] **Step 1:** Narrow `getR2Config` / `saveR2Config` / `isR2Configured` to public fields only; delete secret fields from ConfigModal UI.
- [ ] **Step 2:** In `saveDOMSnapshot` / `publishDemo`, delete branches that call `uploadDOMSnapshotToR2` / `uploadManifestToR2` / `createR2Client`. On missing Function/presign, surface a clear error (do not silently fall back to secrets).
- [ ] **Step 3:** Strip extension SW imports of upload helpers; leave snapshot handoff via Studio only.
- [ ] **Step 4:** Optionally split `packages/common/src/storage/r2Client.ts` into `r2Fetch.ts` (browser-safe) vs server upload helpers, and stop barrel-exporting S3 client from `index.ts` if tree-shaking risk remains.
- [ ] **Step 5:** Harden `harness-verify.js` secret scan; run `npm run verify`.

**Verify:** Grep client+ext for `secretAccessKey|VITE_R2_SECRET|uploadDOMSnapshotToR2` → zero hits. Manual: save snapshot + publish still works when Functions are configured.

---

### Task 0.2: Scrub secrets from captured DOM snapshots

**Why:** Serializer copies password and hidden input values into JSON that becomes public on R2.

**Files:**
- Modify: `packages/common/src/dom/serializer.ts` (form-state pass ~330–345)
- Optionally: `captureDOMSnapshot` attribute copy for `clickedElement.attributes`

- [ ] **Step 1:** When preserving input state, skip `type="password"` (leave empty / `value=""`), and either blank or omit `type="hidden"` values (prefer blank to keep form layout).
- [ ] **Step 2:** Strip `value` from `clickedElement.attributes` when the clicked element is password/hidden.
- [ ] **Step 3:** Fix index pairing bug: pair live→clone form controls / images **before** removing tracking pixels / recorder widgets, or tag nodes with a temporary data attribute before clone mutations.
- [ ] **Step 4:** Smoke-test: record a page with a password field → inspect snapshot JSON → password empty; images still inline correctly.

**Verify:** Snapshot JSON has no password values; non-password form state still restores in Studio/Player.

---

### Task 0.3: Lock down Storage + ownership RBAC

**Why:** Draft snapshots are world-readable; any signed-in user can write drafts; any creator can overwrite/delete any guide; Studio steals `authorId` on open.

**Files:**
- Modify: `storage.rules`
- Modify: `firestore.rules`
- Modify: `packages/functions/src/index.ts` (`publishTourManifest`, `deleteTourAssets`, `unpublishTourManifest`, `getPresignedUploadUrl`, `getDraftSnapshot`)
- Modify: `packages/client/src/components/studio/StudioEditor.tsx` (~499–506 ownership rewrite)
- Modify: `packages/client/src/services/demoService.ts` (`subscribeDemos` / `getDemos` filtering)

**Target rules (intent):**
- Storage `drafts/{demoId}/**`: read/write only if `request.auth != null` AND caller is `creator`/`super_admin` (match users/{uid}.role). Prefer also tying demo ownership once demos are readable under rules.
- Firestore demos: creators may write only docs where `authorId == request.auth.uid` (or super_admin). Reads for authenticated creators: own docs + optionally all for super_admin.
- Functions: before mutate, load demo and require `authorId === auth.uid || role === super_admin`.
- Validate `demoId`/`stepId` against `^[a-zA-Z0-9_-]+$` (reject `..`, `/`).

- [ ] **Step 1:** Rewrite `storage.rules` — remove `allow read: if true` and open write-for-any-auth.
- [ ] **Step 2:** Tighten `firestore.rules` demo write predicates to ownership.
- [ ] **Step 3:** Add ownership + path validation guards in the five mutate/read-draft functions.
- [ ] **Step 4:** Remove Studio `loadData` block that reassigns `authorId` to the opener. Super admins may edit without taking ownership; creators opening foreign guides should be read-only or redirected (pick: **block with toast** for creators).
- [ ] **Step 5:** Filter `subscribeDemos`/`getDemos` so creators only receive their demos (super_admin sees all). Keep localStorage merge from resurrecting foreign/deleted guides (respect tombstones).

**Verify:** Non-owner creator cannot update/delete another guide (rules + UI). Unauthenticated fetch of a draft Storage URL fails. Deploy rules only when user explicitly requests deploy.

---

### Task 0.4: Harden extension ↔ Studio postMessage bridge

**Why:** Any page can spoof sync/start/request messages; SYNC prune can delete fresh recordings.

**Files:**
- Modify: `packages/ext-tour/src/content/recorder.ts`
- Modify: `packages/ext-tour/src/background/serviceWorker.ts`
- Modify: `packages/client/src/components/studio/StudioEditor.tsx` (`handleWindowMessage`)
- Modify: `packages/client/src/components/dashboard/Dashboard.tsx` (extension check listener)
- Prefer Create: `packages/common/src/types/extensionMessages.ts` (shared message type constants)

- [ ] **Step 1:** Define shared message type string constants in `common`.
- [ ] **Step 2:** Studio listeners: ignore messages unless `event.source === window` and `event.origin` is same-origin (or allowlisted studio hosts).
- [ ] **Step 3:** Content-script page bridge: only accept Studio-bound message types when `window.location` is a Studio host (localhost / `*.rsamdio.org` / configured `VITE_STUDIO_URL` host). Never accept `SYNC_DEMOS` / `START_RECORDING` from arbitrary sites.
- [ ] **Step 4:** Fix prune logic: never delete `recordedTours[demoId]` for demos created in the last N minutes OR while `activeTourSession` exists OR when `?source=extension` import is in flight. Prefer allowlist prune (delete only explicit ghosts) over denylist.
- [ ] **Step 5:** Popup “Finish & Open Studio” must not open a second tab if SW already opened one (return the tab id from STOP_RECORDING).

**Verify:** On a non-Studio site, forged `postMessage` cannot start recording or dump tours. Fresh recording survives Studio open. Single Studio tab on finish.

---

## Wave 1 — Authoring loop integrity (complete creator experience)

### Task 1.1: Fix Test Player / `?preview=true` zero-steps bug

**Why:** Preview skips R2 and rebuilds from localStorage with the wrong steps shape → empty walkthrough.

**Files:**
- Modify: `packages/client/src/services/publicTourService.ts` (~120–176)
- Align with working builder in `demoService.loadPublicTourManifest` if still present, or delete the duplicate and import one shared helper under a non-Firebase module (keep public bundle clean).

- [ ] **Step 1:** Read steps as `stepsMap[demo.id]` (array), not `Object.values(stepsMap).filter(s => s.demoId === …)`.
- [ ] **Step 2:** Honor `demo.stepOrder` when building `StepManifest[]`.
- [ ] **Step 3:** Prefer IndexedDB / `manifest_*` cache before broken draft rebuild when `isPreview`.
- [ ] **Step 4:** Manual: Studio → Test Player → all steps render with correct order and snapshots.

**Verify:** `?preview=true` on a dirty draft shows every step; snapshot self-heal still works if one URL is missing.

---

### Task 1.2: Make unpublish / delete / catalog actually consistent

**Why:** Unpublish client fallback leaves R2 live; catalog can go stale; metadata edits on published guides don’t refresh Edge.

**Files:**
- Modify: `packages/client/src/services/demoService.ts` (`unpublishDemo`, `deleteDemo`, `updateDemo`)
- Modify: `packages/functions/src/index.ts` (`unpublishTourManifest`, `syncCatalogToR2`, optionally new `syncPublishedCatalogEntry`)
- Modify: Studio/Dashboard unpublish UX error handling

- [ ] **Step 1:** `unpublishDemo`: if callable fails, **do not** claim success; surface retry. Never set local `isPublished=false` alone as “done”.
- [ ] **Step 2:** On successful unpublish, clear `manifest_${id}` and `manifest_${slug}` (already partially done) and confirm catalog rebuild ran (return flag from function).
- [ ] **Step 3:** `deleteDemo`: also clear `manifest_*` localStorage keys (parity with unpublish).
- [ ] **Step 4:** When updating metadata on an already-published demo (title, tags, featured, cover, slug), call a lightweight catalog resync (extend `publishTourManifest` with `catalogOnly` or add `syncCatalog` callable) so the public directory updates without full republish.
- [ ] **Step 5:** Make `syncCatalogToR2` failures fail the callable (or return `catalogSynced:false` and show Studio warning) instead of silent `console.warn` + `success:true`.

**Verify:** Unpublish removes `manifest.json` and catalog entry; direct old URL 404s. Delete leaves no R2 prefix objects. Featured toggle on live guide appears on landing after refresh.

---

### Task 1.3: Defaults inheritance without publish flattening

**Why:** Publish writes `stepType: step.stepType || 'tooltip'` and `showBeacon: step.showBeacon !== false`, so demo-level defaults never apply at play time for incomplete steps. Studio “Apply defaults” overwrites per-step brand fields inconsistently.

**Files:**
- Modify: `packages/client/src/services/demoService.ts` (`publishDemo` StepManifest mapping)
- Modify: `packages/functions/src/index.ts` if it remaps steps
- Modify: `packages/client/src/components/studio/StudioEditor.tsx` (`applyDefaultsToSteps`, `handleCreateStepAtElement`)
- Modify: `PublicTourPlayer.tsx` resolution block (keep ADR-007 order; ensure manifest can omit fields)

- [ ] **Step 1:** Publish mapper: pass through `step.stepType`, `showBeacon`, visual tokens as-is (undefined allowed). Keep `defaultStepSettings` on `TourManifest`.
- [ ] **Step 2:** Player already resolves with `??` — confirm modal/target guard from ADR-008 remains.
- [ ] **Step 3:** `handleCreateStepAtElement` must seed from element-specific defaults (same as `handleAddStep`).
- [ ] **Step 4:** `applyDefaultsToSteps`: only fill empty/undefined fields unless user opts into “force overwrite”; never clobber content fields.
- [ ] **Step 5:** Publish a guide with only demo-level tooltip defaults set → public player matches Studio preview.

**Verify:** Changing demo beacon default without force-apply updates playback for steps that didn’t override; force-apply updates all.

---

### Task 1.4: Slug uniqueness + validation enforcement

**Why:** Slug rules disagree (`_` allowed in UI vs not in validator); no collision check; duplicate titles collide on vanity URLs.

**Files:**
- Modify: `packages/client/src/services/demoService.ts` (`validateSlug`, `generateSlugFromTitle`, `createDemo`, `duplicateDemo`, `updateDemo`)
- Modify: Studio Guide Settings slug input
- Optionally: function-side reject on publish if slug collides in catalog/Firestore

- [ ] **Step 1:** Single slug regex: `^[a-z0-9]+(?:-[a-z0-9]+)*$` (no underscores); shared by UI + `validateSlug`.
- [ ] **Step 2:** On create/update/publish, query for existing slug ≠ current id; if taken, auto-suffix `-2`, `-3`, … or block with error (prefer **block in settings**, **auto-suffix on create/duplicate**).
- [ ] **Step 3:** Include `RESERVED_SLUGS` check on save/publish, not display-only.
- [ ] **Step 4:** Publish callable rejects reserved/colliding slug with `invalid-argument`.

**Verify:** Two “Onboarding” guides get distinct public URLs; invalid slug cannot publish.

---

## Wave 2 — Playback & polish (complete viewer + creator UX)

### Task 2.1: Public player robustness

**Files:** `PublicTourPlayer.tsx`, `publicTourService.ts`, `seo.ts` as needed

- [ ] Re-attach iframe `keydown` listeners **after** each rehydration (same place scroll listeners attach).
- [ ] Add AbortSignal timeouts to snapshot fetches in `publicTourService.getDOMSnapshot`.
- [ ] Enforce `allowStepJumping` consistently (progress dots already; document that action buttons/arrows intentionally bypass for branching — or gate dots-only in UI copy).
- [ ] Wire or remove unused `displayMode` (`standard` | `responsive`) — either implement responsive iframe scaling or drop from settings UI to avoid false affordance.
- [ ] Prefetch: optionally write next snapshot into IDB for repeat viewers (optional; keep network-first).

**Verify:** Keyboard works for every step inside iframe focus; slow network shows loading not hang; settings UI matches runtime behavior.

---

### Task 2.2: Studio save-model honesty + less footguns

**Files:** `StudioEditor.tsx`, `Dashboard.tsx`

- [ ] Clarify UX: dirty text edits need Save; structural ops that auto-persist should toast “Saved”.
- [ ] Cap undo history (e.g. 50 entries) and avoid pushing full step arrays on every keystroke (debounce history).
- [ ] Stop mutating `targetSelector` + `saveStep` from the RAF auto-heal path; queue a single debounced persist outside rAF.
- [ ] Replace critical `alert`/`confirm` with existing modal patterns for publish/delete/unpublish.

**Verify:** Typing title doesn’t explode memory; heal doesn’t spam Firestore; delete/publish confirmations match brand UI.

---

### Task 2.3: Headers / clickjacking / analytics hygiene

**Files:** `packages/client/public/_headers`, `netlify.toml`, `App.tsx`

- [ ] Remove trailing `*` from `frame-ancestors` (keep only intentional embed allowlist, or `frame-ancestors 'self'` for `/admin/*` via separate header paths).
- [ ] Dedupe GA first-page hit (`index.html` vs `AnalyticsTracker`).
- [ ] Don’t send `location.search` with secrets-ish redirect params to GA on admin login if avoidable.

**Verify:** `/admin` cannot be framed by random origins; GA pageviews aren’t doubled on home.

---

### Task 2.4: Catalog / SEO script parity

**Files:** `packages/functions/src/index.ts` (`syncCatalogToR2`), `scripts/prerender-guides.js`, `scripts/generate-sitemap.js`

- [ ] Add `stepCount` (and drop or populate `targetUrl`) so prerender templates don’t render empty fields.
- [ ] Ensure IndexNow + prerender canonicals prefer vanity `/{slug}` consistently (ADR-010).
- [ ] Document that Netlify build ships committed extension zip — add `package-extension` to Netlify build **or** CI check that zip mtime ≥ ext source.

**Verify:** Prerendered guide HTML shows step count; sitemap lists vanity + view URLs; build fails or warns on stale extension zip.

---

## Wave 3 — Structural upgrades (enable faster future work)

> Not blockers for “complete experience,” but critical to keep shipping safely.

### Task 3.1: Split `StudioEditor.tsx` by pane/responsibility

Extract without behavior change:
- `hooks/useStudioSteps.ts` (CRUD, reorder, history)
- `hooks/useStudioCanvas.ts` (iframe listeners, targeting, heal)
- `components/studio/PublishFlow.tsx`
- `components/studio/GuideSettingsModal.tsx` (already partially inline)
- Keep a thin `StudioEditor` shell.

**Verify:** Existing authoring flows unchanged; `npm run build:client` passes.

### Task 3.2: Deduplicate manifest / blank-snapshot / public loaders

Single modules:
- `packages/client/src/services/manifestBuilder.ts` (StepDocument[] → TourManifest)
- `packages/client/src/services/blankSnapshot.ts`
- Public-safe vs admin variants clearly separated.

### Task 3.3: Shared extension protocol + versioning

Move message types to `common`; bump extension version in one place; add origin allowlist config from `APP_PRODUCTION_URL` / `VITE_STUDIO_URL`.

---

## Execution order (recommended)

```
Wave 0.1 secrets → 0.2 serializer privacy → 0.3 RBAC/ownership → 0.4 extension bridge
    ↓
Wave 1.1 Test Player → 1.2 unpublish/catalog → 1.3 defaults → 1.4 slugs
    ↓
Wave 2 player/studio polish + headers/SEO
    ↓
Wave 3 structural splits (optional parallel after Wave 1)
```

Do **not** start Wave 3 mid-Wave-0; refactors on top of broken trust make review harder.

## Out of scope (intentionally deferred)

- Full Studio redesign / new step types beyond existing tooltip|beacon|spotlight|modal
- Migrating off Firebase or R2
- Implementing docs-only `pending` approval UX (skill mentions it; code denies — schedule separately if product wants approve flow)
- Node 20 → 22 Functions runtime bump (track separately before Apr 2026 EOL)

## Test plan (cross-cutting)

After each wave:
1. `npm run verify`
2. Manual creator path: create → record 2 steps → privacy blur → save → Test Player → publish → open vanity URL in private window → unpublish → confirm 404 → republish → delete → confirm R2 empty / catalog gone
3. Second creator account: cannot edit first creator’s guide
4. Extension: record on third-party site → Finish → single Studio tab → steps imported once

## Progress tracking

| Wave | Status |
|---|---|
| 0 Trust & Safety | Done (local; deploy rules/functions when ready) |
| 1 Authoring integrity | Done (local; deploy functions when ready) |
| 2 Playback & polish | Done (local; deploy Netlify + rules/functions together) |
| 3 Structural upgrades | Not started |

---

## Handoff

Plan saved for execution. Recommended approach: **Wave 0 first** as one PR/batch, then Wave 1, then Wave 2. Wave 3 can follow once behavior is stable.
