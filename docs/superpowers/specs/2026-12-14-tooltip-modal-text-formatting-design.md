# Tooltip & Modal Text Size + Formatting

**Date:** 2026-12-14  
**Status:** Approved  
**Product:** NAVIGATE Studio + Public Tour Player

---

## Problem

Tooltip and modal copy is plain text only. Title and description use small fixed font sizes with no bold, italic, highlight, or lists. That hurts readability and makes instructional steps harder to scan.

## Goals

- Let creators set **Small / Medium / Large** size for **title** and **description** independently.
- Let creators format **description** with **bold**, **italic**, **highlight**, **bullets**, and **numbered lists**.
- Keep titles as plain short headings (size + weight only; no Markdown in titles).
- Keep Edge manifests small and safe (no WYSIWYG HTML editor dependency).
- Preserve backward compatibility for existing published guides.

## Non-goals (v1)

- Links, images, headings, tables, or custom highlight colors beyond theme accent.
- Contenteditable / full WYSIWYG editor.
- Markdown inside titles.
- Changing global guide typography outside step callouts.

## Approach

**Lightweight Markdown for description + size presets for title and description.**

### Data model

Extend `StepDocument` and `StepManifest` (and draft/publish mapping) with optional fields:

| Field | Type | Default | Notes |
| --- | --- | --- | --- |
| `titleSize` | `'sm' \| 'md' \| 'lg'` | `'md'` | Plain title only |
| `descriptionSize` | `'sm' \| 'md' \| 'lg'` | `'md'` | Applies to rendered description |
| `description` | `string` | (existing) | May contain Markdown subset |

Existing steps without size fields behave as `md` (closest to current UI).

Optional later (not required for v1): guide-level defaults under `defaultStepSettings` for new steps only.

### Markdown subset (description only)

Supported authoring/render:

- `**bold**` or `__bold__`
- `*italic*` or `_italic_`
- `==highlight==` (rendered as `<mark>` styled with step theme accent)
- Unordered lists: lines starting with `- ` or `* `
- Ordered lists: lines starting with `1. `, `2. `, …
- Paragraph breaks: blank lines
- Soft line breaks: single newlines → `<br>` within a paragraph where useful

Not supported in v1: raw HTML, links, images, code fences, headings.

### Security

Shared renderer must:

1. Escape all raw text first.
2. Apply only the Markdown transforms above to produce a fixed allowlist of tags (`strong`, `em`, `mark`, `ul`, `ol`, `li`, `p`, `br`).
3. Never pass unsanitized HTML from the author into `dangerouslySetInnerHTML` without this pipeline.

Studio canvas and Public Tour Player must use the **same** helper from `@serverless-tour/common` (or a thin client wrapper around it) so preview matches playback.

### Size tokens

Approximate CSS mapping (tooltip card; modal scales slightly larger):

| Preset | Title (tooltip) | Description (tooltip) | Title (modal) | Description (modal) |
| --- | --- | --- | --- | --- |
| `sm` | ~14px / semibold | ~12px | ~18px | ~13px |
| `md` | ~16px / bold | ~13–14px | ~22–24px | ~14–15px |
| `lg` | ~18–20px / extrabold | ~15–16px | ~28px | ~16–17px |

Exact Tailwind classes live in a shared helper next to CTA/align helpers so Studio and player stay aligned.

### Studio UX (Content tab)

- **Title row:** existing align controls + `S / M / L` size toggles.
- **Description:**
  - `S / M / L` size toggles.
  - Compact toolbar: Bold, Italic, Highlight, Bullets, Numbered.
  - Toolbar inserts/wraps Markdown around the current textarea selection (or inserts a template list at the cursor).
  - Textarea continues to show Markdown source (lightweight, not WYSIWYG).
  - Live canvas tooltip/modal renders sizes + Markdown immediately.

### Player UX

- Apply `titleSize` / `descriptionSize` classes on tooltip and modal copy.
- Render description via the shared Markdown helper.
- Highlight (`mark`) uses step `themeColor` (or guide theme primary) at low opacity background + readable text.
- Lists use comfortable spacing; respect existing `textAlign` for paragraphs (lists remain start-aligned for readability even when title is centered, unless align is left).

**List + align rule:** When `textAlign` is `center` or `right`, paragraph text follows align; `ul`/`ol` stay `text-left` (or start) inside the card so bullets remain readable.

### Publish / preview

- `publishDemo` / draft manifest builders copy `titleSize` and `descriptionSize` into step manifests.
- Preview (`?preview=true`) already rebuilds from local steps; new fields flow automatically once present on step docs.
- No R2 schema version bump required beyond additive optional fields.

### Migration

- No migration job. Missing fields → `md`.
- Plain descriptions without Markdown continue to render as escaped text paragraphs.

## Implementation sketch (for planning)

1. Types in `packages/common` + Markdown render + size class helpers.
2. Studio Content tab controls + textarea toolbar + canvas render.
3. PublicTourPlayer tooltip/modal render.
4. Publish/draft mapping + INDEX update.
5. Manual check: tooltip + modal, all three sizes, each format mark, old guide without new fields.

## Success criteria

- Creator can set title and description to S/M/L and see the change in Studio and Test Player.
- Creator can bold, italicize, highlight, and add bullet/numbered lists in description; player matches canvas.
- Old guides look unchanged (default medium, plain text).
- No XSS from description content in the player.
