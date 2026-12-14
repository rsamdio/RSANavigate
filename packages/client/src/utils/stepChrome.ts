/** Shared callout / CTA class helpers so Studio canvas and the public player stay in sync. */

export type StepButtonLayout = 'full' | 'right' | 'center' | 'left';
export type StepTextAlign = 'left' | 'center' | 'right';
export type StepTextSize = 'sm' | 'md' | 'lg';
export type StepCalloutSurface = 'tooltip' | 'modal';

export function normalizeStepTextSize(size?: StepTextSize | string): StepTextSize {
  if (size === 'sm' || size === 'lg') return size;
  return 'md';
}

export function stepTitleSizeClass(
  size?: StepTextSize | string,
  surface: StepCalloutSurface = 'tooltip'
): string {
  const s = normalizeStepTextSize(size);
  if (surface === 'modal') {
    if (s === 'sm') return 'text-lg font-bold';
    if (s === 'lg') return 'text-3xl font-extrabold';
    return 'text-2xl font-extrabold';
  }
  if (s === 'sm') return 'text-sm font-semibold';
  if (s === 'lg') return 'text-xl font-extrabold';
  return 'text-base font-bold';
}

export function stepDescriptionSizeClass(
  size?: StepTextSize | string,
  surface: StepCalloutSurface = 'tooltip'
): string {
  const s = normalizeStepTextSize(size);
  if (surface === 'modal') {
    if (s === 'sm') return 'text-xs leading-relaxed';
    if (s === 'lg') return 'text-base leading-relaxed';
    return 'text-sm leading-relaxed';
  }
  if (s === 'sm') return 'text-[11px] leading-relaxed';
  if (s === 'lg') return 'text-sm leading-relaxed';
  return 'text-xs leading-relaxed';
}

export function stepCtaRowClass(layout?: StepButtonLayout | string): string {
  switch (layout) {
    case 'full':
      return 'flex-col w-full items-stretch';
    case 'center':
      return 'justify-center';
    case 'left':
      return 'justify-start';
    case 'right':
    default:
      return 'justify-end';
  }
}

export function stepTextAlignClass(align?: StepTextAlign | string): string {
  if (align === 'center') return 'text-center';
  if (align === 'right') return 'text-right';
  return 'text-left';
}

export function stepCtaDividerClass(cardStyle?: string): string {
  return cardStyle === 'dark' ? 'border-slate-700' : 'border-slate-100';
}
