/**
 * Safe subset Markdown for step descriptions (tooltip / modal body).
 * Escape-first: never trust raw author HTML.
 */

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Inline transforms on already-escaped text. */
export function renderStepMarkdownInline(escaped: string): string {
  let out = escaped;
  // Highlight before emphasis so ==...== is stable
  out = out.replace(/==([^=]+)==/g, '<mark>$1</mark>');
  // Bold (** / __) before single-marker italic
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/__([^_]+)__/g, '<strong>$1</strong>');
  out = out.replace(/(^|[^*\w])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');
  out = out.replace(/(^|[^_\w])_([^_\n]+)_(?!_)/g, '$1<em>$2</em>');
  return out;
}

function isUnorderedItem(line: string): boolean {
  return /^[-*] /.test(line);
}

function isOrderedItem(line: string): boolean {
  return /^\d+\. /.test(line);
}

function stripListMarker(line: string): string {
  if (isUnorderedItem(line)) return line.slice(2);
  const m = line.match(/^\d+\.\s+(.*)$/);
  return m ? m[1] : line;
}

/**
 * Convert author Markdown (subset) into safe HTML for callout descriptions.
 */
export function renderStepMarkdown(src: string): string {
  if (!src || !src.trim()) return '';

  const lines = src.replace(/\r\n/g, '\n').split('\n');
  const blocks: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (line.trim() === '') {
      i += 1;
      continue;
    }

    if (isUnorderedItem(line)) {
      const items: string[] = [];
      while (i < lines.length && isUnorderedItem(lines[i])) {
        items.push(
          `<li>${renderStepMarkdownInline(escapeHtml(stripListMarker(lines[i])))}</li>`
        );
        i += 1;
      }
      blocks.push(`<ul>${items.join('')}</ul>`);
      continue;
    }

    if (isOrderedItem(line)) {
      const items: string[] = [];
      while (i < lines.length && isOrderedItem(lines[i])) {
        items.push(
          `<li>${renderStepMarkdownInline(escapeHtml(stripListMarker(lines[i])))}</li>`
        );
        i += 1;
      }
      blocks.push(`<ol>${items.join('')}</ol>`);
      continue;
    }

    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !isUnorderedItem(lines[i]) &&
      !isOrderedItem(lines[i])
    ) {
      paraLines.push(lines[i]);
      i += 1;
    }
    const joined = paraLines.map((l) => renderStepMarkdownInline(escapeHtml(l))).join('<br>');
    blocks.push(`<p>${joined}</p>`);
  }

  return blocks.join('');
}
