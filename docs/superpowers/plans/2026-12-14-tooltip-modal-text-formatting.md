# Tooltip & Modal Text Formatting Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add Small/Medium/Large title & description sizes plus safe Markdown formatting (bold, italic, highlight, bullets, numbered lists) for tooltip/modal step copy in Studio and the public player.

**Architecture:** Additive optional fields on `StepDocument` / `StepManifest`. Description remains a string; a shared escape-first Markdown renderer in `@serverless-tour/common` powers Studio canvas and PublicTourPlayer. Size presets map to shared Tailwind class helpers in the client.

**Tech Stack:** TypeScript, React, existing StudioEditor / PublicTourPlayer, publish mapping in `demoService` / `publicTourService`.

**Spec:** [`docs/superpowers/specs/2026-12-14-tooltip-modal-text-formatting-design.md`](../specs/2026-12-14-tooltip-modal-text-formatting-design.md)

---

## File map

| File | Responsibility |
| --- | --- |
| `packages/common/src/types/demo.ts` | `StepTextSize`, `titleSize`, `descriptionSize` on step types |
| `packages/common/src/dom/stepMarkdown.ts` (new) | Escape + Markdown subset → safe HTML |
| `packages/common/src/index.ts` | Export renderer |
| `packages/client/src/utils/stepChrome.ts` | Title/description size Tailwind classes |
| `packages/client/src/components/studio/StudioEditor.tsx` | Size toggles, Markdown toolbar, canvas render |
| `packages/client/src/components/player/PublicTourPlayer.tsx` | Size + Markdown render |
| `packages/client/src/services/demoService.ts` | Publish/duplicate field mapping |
| `packages/client/src/services/publicTourService.ts` | Draft manifest field mapping |
| `.agents/INDEX.md` | Index new helper |

---

### Task 1: Types + Markdown renderer + size classes

**Files:**
- Modify: `packages/common/src/types/demo.ts`
- Create: `packages/common/src/dom/stepMarkdown.ts`
- Modify: `packages/common/src/index.ts`
- Modify: `packages/client/src/utils/stepChrome.ts`

- [ ] Add `export type StepTextSize = 'sm' | 'md' | 'lg'`
- [ ] Add optional `titleSize?` / `descriptionSize?` to `StepDocument` and `StepManifest`
- [ ] Implement `renderStepMarkdown(src: string): string` (escape → bold/italic/highlight → paragraphs/lists/`<br>`)
- [ ] Export from common `index.ts`
- [ ] Add `stepTitleSizeClass(size, surface: 'tooltip' | 'modal')` and `stepDescriptionSizeClass(...)` in `stepChrome.ts`
- [ ] `npx tsc --noEmit` in `packages/common`

### Task 2: Studio Content tab + canvas

**Files:**
- Modify: `packages/client/src/components/studio/StudioEditor.tsx`

- [ ] Title: S/M/L toggles writing `titleSize`
- [ ] Description: S/M/L + toolbar (Bold/Italic/Highlight/Bullets/Numbered) wrapping textarea selection
- [ ] Canvas tooltip/modal: apply size classes; description via `dangerouslySetInnerHTML` only with `renderStepMarkdown`
- [ ] Highlight `<mark>` styled with `themeColor`

### Task 3: Public player + publish mapping

**Files:**
- Modify: `packages/client/src/components/player/PublicTourPlayer.tsx`
- Modify: `packages/client/src/services/demoService.ts`
- Modify: `packages/client/src/services/publicTourService.ts`
- Modify: `.agents/INDEX.md`

- [ ] Mirror Studio rendering for tooltip + modal
- [ ] Map `titleSize` / `descriptionSize` in publish + draft builders (+ duplicate if applicable)
- [ ] Update INDEX for `stepMarkdown.ts`
- [ ] `npx tsc --noEmit` in client + common
