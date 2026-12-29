import {
  OrientationOption,
  PaperSizeOption,
} from '../services/reportExportService';

export type DuplexEdgeOption = 'none' | 'long_edge' | 'short_edge';

export const PAPER_SIZE_OPTIONS: Array<{
  value: PaperSizeOption;
  label: string;
  shortLabel: string;
}> = [
  { value: 'a4', label: 'A4 Paper', shortLabel: 'A4' },
  { value: 'legal', label: 'Legal Paper', shortLabel: 'Legal' },
  { value: 'a5', label: 'A5 Paper', shortLabel: 'A5' },
  { value: 'letter', label: 'Letter Paper', shortLabel: 'Letter' },
];

export const DUPLEX_EDGE_OPTIONS: Array<{
  value: DuplexEdgeOption;
  label: string;
}> = [
  { value: 'none', label: '1-Sided' },
  { value: 'long_edge', label: 'Flip Long Edge' },
  { value: 'short_edge', label: 'Flip Short Edge' },
];

export const PAPER_DIMS_MM: Record<PaperSizeOption, { w: number; h: number }> = {
  a4: { w: 210, h: 297 },
  legal: { w: 216, h: 356 },
  a5: { w: 148, h: 210 },
  letter: { w: 216, h: 279 },
};

export interface PrintSheetScale {
  sheetWidthMm: number;
  sheetMinHeightMm: number;
  tableText: string;
  cellPad: string;
  headPad: string;
  logoSize: string;
  titleText: string;
  subTitleText: string;
  govText: string;
  metaText: string;
  sigText: string;
  sigMarginTop: string;
  headerPad: string;
}

/**
 * Returns crisp, compressed typography, padding, and paper-matched dimensions
 * so dense government tables fit cleanly inside A4, Legal, A5, and Letter
 * across both Portrait and Landscape without overlapping or clipping cells.
 */
export function getPrintSheetScale(
  paperSize: PaperSizeOption,
  orientation: OrientationOption,
  density: 'compact' | 'ultra' = 'compact'
): PrintSheetScale {
  const dims = PAPER_DIMS_MM[paperSize];
  const isPortrait = orientation === 'portrait';
  const isA5 = paperSize === 'a5';
  const isLegal = paperSize === 'legal';

  const sheetWidthMm = isPortrait ? dims.w - 8 : dims.h - 8;
  const sheetMinHeightMm = isPortrait ? dims.h - 8 : dims.w - 8;

  if (density === 'ultra') {
    if (isA5) {
      return {
        sheetWidthMm,
        sheetMinHeightMm,
        tableText: isPortrait
          ? 'text-[5.4px] leading-[1.14]'
          : 'text-[5.8px] leading-[1.15]',
        cellPad: isPortrait ? 'p-[1px]' : 'p-[1.5px]',
        headPad: isPortrait ? 'p-[1.5px]' : 'p-[2px]',
        logoSize: isPortrait ? 'w-6 h-6' : 'w-7 h-7',
        titleText: isPortrait ? 'text-[7.5px]' : 'text-[8.5px]',
        subTitleText: isPortrait ? 'text-[6.5px]' : 'text-[7.5px]',
        govText: isPortrait ? 'text-[6px]' : 'text-[7px]',
        metaText: isPortrait ? 'text-[5.8px]' : 'text-[6.5px]',
        sigText: isPortrait ? 'text-[5.8px]' : 'text-[6.5px]',
        sigMarginTop: 'mt-3',
        headerPad: 'pb-1 mb-1',
      };
    }
    if (isPortrait) {
      return {
        sheetWidthMm,
        sheetMinHeightMm,
        tableText: 'text-[6px] leading-[1.15]',
        cellPad: 'px-[1.5px] py-[1.5px]',
        headPad: 'px-[1.5px] py-[2px]',
        logoSize: 'w-7 h-7',
        titleText: 'text-[8.5px]',
        subTitleText: 'text-[7.4px]',
        govText: 'text-[6.6px]',
        metaText: 'text-[6.4px]',
        sigText: 'text-[6.4px]',
        sigMarginTop: 'mt-4',
        headerPad: 'pb-1 mb-1.5',
      };
    }
    return {
      sheetWidthMm,
      sheetMinHeightMm,
      tableText: isLegal
        ? 'text-[7px] leading-[1.16]'
        : 'text-[6.6px] leading-[1.15]',
      cellPad: 'px-[2.5px] py-[1.5px]',
      headPad: 'px-[2.5px] py-[2px]',
      logoSize: 'w-8 h-8',
      titleText: 'text-[10px]',
      subTitleText: 'text-[8.4px]',
      govText: 'text-[7.6px]',
      metaText: 'text-[7.2px]',
      sigText: 'text-[7.2px]',
      sigMarginTop: 'mt-5',
      headerPad: 'pb-1.5 mb-1.5',
    };
  }

  // Standard compact density (<= 10 columns)
  if (isA5) {
    return {
      sheetWidthMm,
      sheetMinHeightMm,
      tableText: isPortrait
        ? 'text-[5.5px] leading-[1.14]'
        : 'text-[6px] leading-[1.15]',
      cellPad: isPortrait ? 'px-[1.5px] py-[1.5px]' : 'px-[2px] py-[1.5px]',
      headPad: isPortrait ? 'px-[1.5px] py-[2px]' : 'px-[2px] py-[2px]',
      logoSize: isPortrait ? 'w-6 h-6' : 'w-7 h-7',
      titleText: isPortrait ? 'text-[7.8px]' : 'text-[9px]',
      subTitleText: isPortrait ? 'text-[6.6px]' : 'text-[7.8px]',
      govText: isPortrait ? 'text-[6.2px]' : 'text-[7px]',
      metaText: isPortrait ? 'text-[6px]' : 'text-[6.8px]',
      sigText: isPortrait ? 'text-[6px]' : 'text-[6.8px]',
      sigMarginTop: 'mt-4',
      headerPad: 'pb-1 mb-1',
    };
  }

  if (isPortrait) {
    return {
      sheetWidthMm,
      sheetMinHeightMm,
      tableText: 'text-[6.5px] leading-[1.16]',
      cellPad: 'px-[2px] py-[1.5px]',
      headPad: 'px-[2px] py-[2px]',
      logoSize: 'w-8 h-8',
      titleText: 'text-[9px]',
      subTitleText: 'text-[7.6px]',
      govText: 'text-[6.8px]',
      metaText: 'text-[6.6px]',
      sigText: 'text-[6.8px]',
      sigMarginTop: 'mt-5',
      headerPad: 'pb-1.5 mb-1.5',
    };
  }

  return {
    sheetWidthMm,
    sheetMinHeightMm,
    tableText: isLegal
      ? 'text-[7.6px] leading-[1.18]'
      : 'text-[7.2px] leading-[1.16]',
    cellPad: 'px-[3px] py-[2px]',
    headPad: 'px-[3px] py-[2.5px]',
    logoSize: 'w-9 h-9',
    titleText: 'text-[10.5px]',
    subTitleText: 'text-[8.8px]',
    govText: 'text-[8px]',
    metaText: 'text-[7.6px]',
    sigText: 'text-[7.6px]',
    sigMarginTop: 'mt-5',
    headerPad: 'pb-1.5 mb-1.5',
  };
}

/** Shared table cell class that prevents any horizontal overflow or bleed. */
export const PRINT_CELL_WRAP =
  'whitespace-normal break-words [overflow-wrap:anywhere] overflow-hidden align-top';

/** Shared numeric cell class: tabular monospace that wraps cleanly inside borders. */
export const PRINT_NUM_WRAP =
  'whitespace-normal break-words [overflow-wrap:anywhere] overflow-hidden tabular-nums font-mono align-top';

/** CSS Paged Media running header page counter: Page -01-, Page -02-, ... */
export const PRINT_PAGE_NUMBER_CSS = `@top-right {
  content: "Page -" counter(page, decimal-leading-zero) "-";
  font-family: "IBM Plex Mono", ui-monospace, SFMono-Regular, monospace;
  font-size: 7pt;
  font-weight: 700;
  color: #0f172a;
  vertical-align: bottom;
  padding-bottom: 1.2mm;
  padding-right: 1mm;
  white-space: nowrap;
}`;

function parseMarginsMm(marginCss: string): [number, number, number, number] {
  const parts = marginCss
    .trim()
    .split(/\s+/)
    .map((p) => parseFloat(p.replace(/mm$/i, '')))
    .filter((n) => Number.isFinite(n));
  if (parts.length === 1) return [parts[0], parts[0], parts[0], parts[0]];
  if (parts.length === 2) return [parts[0], parts[1], parts[0], parts[1]];
  if (parts.length === 3) return [parts[0], parts[1], parts[2], parts[1]];
  if (parts.length >= 4) return [parts[0], parts[1], parts[2], parts[3]];
  return [8, 5, 6, 5];
}

export function getDuplexEdgeLabel(edge?: DuplexEdgeOption): string {
  if (edge === 'long_edge') return 'Flip Long Edge';
  if (edge === 'short_edge') return 'Flip Short Edge';
  return '1-Sided';
}

/**
 * Generates a consistent @media print @page rule with automated Page -01-
 * header numbering and optional Long Edge / Short Edge duplex binding gutters
 * across A4, Legal, A5, Letter, and slip sizes.
 */
export function buildPrintPageStyle(
  sizeCss: string,
  orientation: 'portrait' | 'landscape',
  marginCss: string,
  fontSizePt = 7,
  duplexEdge: DuplexEdgeOption = 'none',
  showPageNumber = true
): string {
  const topRightCss = !showPageNumber
    ? ''
    : fontSizePt === 7
      ? PRINT_PAGE_NUMBER_CSS
      : `@top-right {
  content: "Page -" counter(page, decimal-leading-zero) "-";
  font-family: "IBM Plex Mono", ui-monospace, SFMono-Regular, monospace;
  font-size: ${fontSizePt}pt;
  font-weight: 700;
  color: #0f172a;
  vertical-align: bottom;
  padding-bottom: 1mm;
  padding-right: 1mm;
  white-space: nowrap;
}`;

  const [t, r, b, l] = parseMarginsMm(marginCss);
  const gutterMm = sizeCss.includes('74mm') ? 3 : 6;
  let duplexRules = '';

  if (duplexEdge === 'long_edge') {
    if (orientation === 'portrait') {
      // Portrait long edge = vertical spine (left on odd/right pages, right on even/left pages)
      duplexRules = `
  @page :right { margin: ${t}mm ${r}mm ${b}mm ${l + gutterMm}mm; }
  @page :left { margin: ${t}mm ${r + gutterMm}mm ${b}mm ${l}mm; }`;
    } else {
      // Landscape long edge = horizontal spine (top on odd pages, bottom on even pages)
      duplexRules = `
  @page :right { margin: ${t + gutterMm}mm ${r}mm ${b}mm ${l}mm; }
  @page :left { margin: ${t}mm ${r}mm ${b + gutterMm}mm ${l}mm; }`;
    }
  } else if (duplexEdge === 'short_edge') {
    if (orientation === 'portrait') {
      // Portrait short edge = top/bottom calendar flip binding
      duplexRules = `
  @page :right { margin: ${t + gutterMm}mm ${r}mm ${b}mm ${l}mm; }
  @page :left { margin: ${t}mm ${r}mm ${b + gutterMm}mm ${l}mm; }`;
    } else {
      // Landscape short edge = left/right book-style binding
      duplexRules = `
  @page :right { margin: ${t}mm ${r}mm ${b}mm ${l + gutterMm}mm; }
  @page :left { margin: ${t}mm ${r + gutterMm}mm ${b}mm ${l}mm; }`;
    }
  }

  return `@media print { @page { size: ${sizeCss} ${orientation}; margin: ${marginCss};${topRightCss ? ` ${topRightCss}` : ''} }${duplexRules} }`;
}

/**
 * Removes the shared dynamic @page stylesheet after printing so the last used
 * paper size/orientation never leaks into a subsequent Chrome print job.
 */
export function clearDynamicPrintPageStyle(
  styleId = 'dynamic-print-page-size'
): void {
  if (typeof document === 'undefined') return;
  const el = document.getElementById(styleId);
  if (el) {
    el.remove();
  }
}

/**
 * Temporarily sets document.title before window.print() so Chrome "Save as PDF"
 * suggests a clean, descriptive filename, and restores the original title
 * automatically after printing (or via the returned cleanup function).
 */
export function setTempPrintTitle(rawTitle: string): () => void {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return () => {};
  }
  const previousTitle = document.title;
  const cleanTitle = rawTitle
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  if (cleanTitle) {
    document.title = cleanTitle;
  }
  let restored = false;
  const restore = () => {
    if (restored) return;
    restored = true;
    document.title = previousTitle;
    window.removeEventListener('afterprint', restore);
  };
  window.addEventListener('afterprint', restore, { once: true });
  return restore;
}

/**
 * Runs cleanup reliably across Desktop Chrome, Android Chrome/PWA, and iOS
 * Safari/PWA where `afterprint` can sometimes be missed when cancelling Print.
 * Also supports `matchMedia('print')` change and a gentle focus fallback.
 */
export function attachSafePrintCleanup(onCleanup: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  let done = false;
  let sawBlur = false;
  let focusTimer = 0;

  const finish = () => {
    if (done) return;
    done = true;
    window.clearTimeout(focusTimer);
    window.removeEventListener('afterprint', finish);
    window.removeEventListener('blur', onBlur);
    window.removeEventListener('focus', onFocus);
    if (mql) {
      try {
        mql.removeEventListener('change', onMqlChange);
      } catch {
        // Older Safari fallback
      }
    }
    onCleanup();
  };

  const onBlur = () => {
    sawBlur = true;
  };

  const onFocus = () => {
    if (!sawBlur) return;
    window.clearTimeout(focusTimer);
    focusTimer = window.setTimeout(finish, 450);
  };

  let mql: MediaQueryList | null = null;
  const onMqlChange = (e: MediaQueryListEvent) => {
    if (!e.matches) finish();
  };

  window.addEventListener('afterprint', finish, { once: true });
  window.addEventListener('blur', onBlur);
  window.addEventListener('focus', onFocus);
  try {
    mql = window.matchMedia('print');
    mql.addEventListener('change', onMqlChange);
  } catch {
    mql = null;
  }

  return () => {
    done = true;
    window.clearTimeout(focusTimer);
    window.removeEventListener('afterprint', finish);
    window.removeEventListener('blur', onBlur);
    window.removeEventListener('focus', onFocus);
    if (mql) {
      try {
        mql.removeEventListener('change', onMqlChange);
      } catch {
        // Older Safari fallback
      }
    }
  };
}
