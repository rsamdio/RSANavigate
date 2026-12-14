/** Shared callout / CTA class helpers so Studio canvas and the public player stay in sync. */

import type { CSSProperties } from 'react';
import type {
  BeaconConfig,
  FocusBackdropType,
  GlobalStepSettings,
  HotspotPlacement,
  StepElementType,
  TargetHighlightType,
  TourTheme
} from '@serverless-tour/common';

export type StepButtonLayout = 'full' | 'right' | 'center' | 'left';
export type StepTextAlign = 'left' | 'center' | 'right';
export type StepTextSize = 'sm' | 'md' | 'lg';
export type StepCalloutSurface = 'tooltip' | 'modal';
export type StepCardStyle = 'solid' | 'glass' | 'dark' | 'outline' | string;

/** Minimal step shape needed to resolve chrome (StepDocument / StepManifest). */
export interface StepChromeSource {
  stepType?: StepElementType | string;
  targetSelector?: string;
  targetCoordinates?: unknown;
  showSpotlight?: boolean;
  showBeacon?: boolean;
  focusBackdrop?: FocusBackdropType;
  targetHighlight?: TargetHighlightType;
  placement?: HotspotPlacement;
  beaconConfig?: BeaconConfig;
  themeColor?: string;
  cardStyle?: StepCardStyle;
  buttonText?: string;
  buttonLayout?: StepButtonLayout | string;
  showBackButton?: boolean;
  backButtonText?: string;
  textAlign?: StepTextAlign | string;
  titleSize?: StepTextSize | string;
  descriptionSize?: StepTextSize | string;
  actions?: unknown[];
}

export interface ResolvedStepChrome {
  stepType: StepElementType;
  isModalMode: boolean;
  isBeaconOnlyMode: boolean;
  showTooltip: boolean;
  focusBackdrop: FocusBackdropType;
  targetHighlight: TargetHighlightType;
  showBeacon: boolean;
  tooltipPlacement: HotspotPlacement;
  beaconAlignment: 'left' | 'center' | 'right';
  beaconStyle: 'pulse' | 'dot' | 'icon';
  beaconIcon?: BeaconConfig['icon'];
  beaconColor: string;
  themeColor: string;
  cardStyle: StepCardStyle;
  buttonText: string;
  buttonLayout: StepButtonLayout;
  showBackButton: boolean;
  backButtonText: string;
  textAlign: StepTextAlign;
  titleSize: StepTextSize;
  descriptionSize: StepTextSize;
  hasBranchActions: boolean;
  /**
   * When the bottom progress pill is visible, primary Next/Back live there —
   * hide the default in-card CTA row (branching actions[] still render on the card).
   */
  primaryCtasInProgressPill: boolean;
  showInCardPrimaryCtas: boolean;
}

export interface ResolveStepChromeOptions {
  defaults?: GlobalStepSettings | null;
  theme?: TourTheme | null;
  /** Demo-level showStepProgress (default true). */
  showStepProgress?: boolean;
  /** Fallback primary button label when finishing the last step. */
  isLastStep?: boolean;
}

/**
 * Single inheritance contract for Studio canvas + public/test player:
 * explicit step field → type-specific defaults → legacy global fields → hardcode.
 */
export function resolveStepChrome(
  step: StepChromeSource | null | undefined,
  options: ResolveStepChromeOptions = {}
): ResolvedStepChrome {
  const defaults = options.defaults || undefined;
  const td = defaults?.tooltipDefaults;
  const bd = defaults?.beaconDefaults;
  const md = defaults?.modalDefaults;

  const hasTarget = Boolean(step?.targetSelector || step?.targetCoordinates);
  const stepType = (step?.stepType ||
    (hasTarget ? 'tooltip' : defaults?.stepType) ||
    'tooltip') as StepElementType;

  const isModalMode = stepType === 'modal';
  const isBeaconOnlyMode = stepType === 'beacon';
  const showTooltip = !isBeaconOnlyMode && !isModalMode;

  const focusBackdrop: FocusBackdropType =
    step?.focusBackdrop ||
    (stepType === 'modal'
      ? md?.focusBackdrop
      : stepType === 'beacon'
        ? bd?.focusBackdrop
        : td?.focusBackdrop) ||
    defaults?.focusBackdrop ||
    (step?.showSpotlight || step?.stepType === 'spotlight' ? 'dim' : 'none');

  const targetHighlight: TargetHighlightType =
    step?.targetHighlight ||
    (stepType === 'beacon' ? bd?.targetHighlight : td?.targetHighlight) ||
    defaults?.targetHighlight ||
    (focusBackdrop !== 'none' ? 'solid' : 'none');

  const showBeacon =
    stepType === 'beacon' ||
    (stepType === 'tooltip' &&
      (step?.showBeacon ?? td?.showBeacon ?? defaults?.showBeacon ?? true)) ||
    (!step?.stepType && (td?.showBeacon ?? defaults?.showBeacon ?? true));

  const tooltipPlacement: HotspotPlacement =
    step?.placement || td?.placement || defaults?.placement || 'bottom';

  const beaconAlignment =
    step?.beaconConfig?.alignment ||
    (stepType === 'beacon' ? bd?.alignment : td?.beaconConfig?.alignment) ||
    defaults?.beaconConfig?.alignment ||
    'center';

  const beaconStyle =
    step?.beaconConfig?.style ||
    (stepType === 'beacon' ? bd?.style : td?.beaconConfig?.style) ||
    defaults?.beaconConfig?.style ||
    'pulse';

  const beaconIcon =
    step?.beaconConfig?.icon !== undefined
      ? step.beaconConfig.icon
      : stepType === 'beacon'
        ? bd?.icon ?? defaults?.beaconConfig?.icon
        : td?.beaconConfig?.icon !== undefined
          ? td.beaconConfig.icon
          : defaults?.beaconConfig?.icon;

  const themeColor =
    step?.themeColor || defaults?.themeColor || options.theme?.primaryColor || '#0c3c60';

  const cardStyle: StepCardStyle =
    step?.cardStyle ||
    (stepType === 'modal' ? md?.cardStyle : td?.cardStyle) ||
    defaults?.cardStyle ||
    'solid';

  const beaconColor =
    step?.beaconConfig?.color ||
    (stepType === 'beacon' ? bd?.color : td?.beaconConfig?.color) ||
    defaults?.beaconConfig?.color ||
    defaults?.themeColor ||
    themeColor;

  const buttonLayout = (step?.buttonLayout || 'right') as StepButtonLayout;
  const showBackButton = step?.showBackButton !== false;
  const backButtonText = step?.backButtonText || 'Back';
  const buttonText =
    step?.buttonText ||
    (options.isLastStep ? 'Finish Guide' : isModalMode ? 'Continue Walkthrough' : 'Next Step');

  const textAlign = (step?.textAlign || (isModalMode ? 'center' : 'left')) as StepTextAlign;
  const titleSize = normalizeStepTextSize(step?.titleSize);
  const descriptionSize = normalizeStepTextSize(step?.descriptionSize);
  const hasBranchActions = Array.isArray(step?.actions) && (step?.actions?.length ?? 0) > 0;

  // Progress pill owns primary Next/Back when enabled (E1). Branching actions[] stay on the card.
  const primaryCtasInProgressPill = options.showStepProgress !== false;
  const showInCardPrimaryCtas = !primaryCtasInProgressPill;

  return {
    stepType,
    isModalMode,
    isBeaconOnlyMode,
    showTooltip,
    focusBackdrop,
    targetHighlight,
    showBeacon,
    tooltipPlacement,
    beaconAlignment,
    beaconStyle,
    beaconIcon,
    beaconColor,
    themeColor,
    cardStyle,
    buttonText,
    buttonLayout,
    showBackButton,
    backButtonText,
    textAlign,
    titleSize,
    descriptionSize,
    hasBranchActions,
    primaryCtasInProgressPill,
    showInCardPrimaryCtas
  };
}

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
      return 'w-full flex-col items-stretch';
    case 'center':
      return 'w-full justify-center';
    case 'left':
      return 'w-full justify-start';
    case 'right':
    default:
      return 'w-full justify-end';
  }
}

/** Tailwind surface classes for tooltip / modal cards (borders applied via calloutCardInlineStyle). */
export function calloutCardClassName(cardStyle?: StepCardStyle, radius: 'xl' | '2xl' | '3xl' = '2xl'): string {
  const radiusClass =
    radius === '3xl' ? 'rounded-3xl' : radius === 'xl' ? 'rounded-xl' : 'rounded-2xl';
  const base = `relative ${radiusClass} shadow-2xl transition-all box-border`;
  switch (cardStyle) {
    case 'glass':
      return `${base} bg-white/90 backdrop-blur-md text-slate-900 shadow-blue-900/10`;
    case 'dark':
      return `${base} bg-slate-900 text-white shadow-2xl`;
    case 'outline':
      return `${base} bg-white text-slate-900 shadow-lg`;
    case 'solid':
    default:
      return `${base} bg-white text-slate-900 shadow-xl`;
  }
}

/**
 * Explicit border styles so outline is even on all four sides.
 * (Avoid mixing Tailwind border + inline borderTop — that often drops one side.)
 */
export function calloutCardInlineStyle(
  cardStyle: StepCardStyle | undefined,
  themeColor: string,
  solidAccentPx = 4
): CSSProperties {
  if (cardStyle === 'outline') {
    return {
      borderStyle: 'solid',
      borderWidth: 2,
      borderColor: themeColor
    };
  }
  if (cardStyle === 'dark') {
    return {
      borderStyle: 'solid',
      borderWidth: 1,
      borderColor: '#1e293b'
    };
  }
  if (cardStyle === 'glass') {
    return {
      borderStyle: 'solid',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.6)'
    };
  }
  // solid — light grey frame + brand accent on top only
  return {
    borderStyle: 'solid',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderTopWidth: solidAccentPx,
    borderTopColor: themeColor
  };
}

export function stepTextAlignClass(align?: StepTextAlign | string): string {
  if (align === 'center') return 'text-center';
  if (align === 'right') return 'text-right';
  return 'text-left';
}

export function stepCtaDividerClass(cardStyle?: string): string {
  return cardStyle === 'dark' ? 'border-slate-700' : 'border-slate-100';
}
