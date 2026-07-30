export const MIN_PDF_WIDTH = 100;
export const MAX_PDF_WIDTH = 4096;

const PDF_EMBED_SELECTOR = '.internal-embed[src], .internal-embed[data-src]';
const WIDTH_TOKEN_PATTERN = /^[0-9]{1,4}$/;
const PDF_PATH_PATTERN = /\.pdf(?:$|[?#])/i;
const WIKI_EMBED_PATTERN = /!\[\[([^\]\r\n]{1,4096})\]\]/g;
const RESIZED_CLASS = 'pdf-resize-embed';
const SCALE_PROPERTY = '--pdf-resize-scale';
const WIDTH_PROPERTY = '--pdf-resize-width';
const HEIGHT_PROPERTY = '--pdf-resize-height';
const MAX_MARKDOWN_SECTION_LENGTH = 100_000;
const RESIZE_OWNERS = new WeakMap<HTMLElement, object>();
const ROOT_OWNERS = new WeakMap<Node, object>();

export function parsePdfWidth(value: string | null | undefined): number | null {
  if (value === null || value === undefined || !WIDTH_TOKEN_PATTERN.test(value)) {
    return null;
  }

  const width = Number.parseInt(value, 10);
  if (width < 1 || width > MAX_PDF_WIDTH) {
    return null;
  }

  return Math.max(width, MIN_PDF_WIDTH);
}

export function isPdfEmbed(element: Element): boolean {
  const source = getPdfSource(element);
  return source !== null && isPdfSource(source);
}

export function parsePdfWidthsFromMarkdown(source: string): Array<number | null> {
  if (source.length > MAX_MARKDOWN_SECTION_LENGTH) {
    return [];
  }

  const widths: Array<number | null> = [];

  for (const match of source.matchAll(WIKI_EMBED_PATTERN)) {
    const embed = match[1];
    const separatorIndex = embed.lastIndexOf('|');
    const target = separatorIndex === -1 ? embed : embed.slice(0, separatorIndex);

    if (!isPdfSource(target)) {
      continue;
    }

    const widthToken = separatorIndex === -1 ? null : embed.slice(separatorIndex + 1);
    widths.push(parsePdfWidth(widthToken));
  }

  return widths;
}

export function clearPdfEmbedSize(element: HTMLElement, owner?: object): void {
  if (owner !== undefined && RESIZE_OWNERS.get(element) !== owner) {
    return;
  }

  element.classList.remove(RESIZED_CLASS);
  element.style.removeProperty(SCALE_PROPERTY);
  element.style.removeProperty('--pdf-resize-unused-height');
  element.style.removeProperty(WIDTH_PROPERTY);
  element.style.removeProperty(HEIGHT_PROPERTY);
  RESIZE_OWNERS.delete(element);
}

export function claimPdfResizeRoot(root: Node, owner: object): void {
  ROOT_OWNERS.set(root, owner);
}

export function releasePdfResizeRoot(root: Node, owner: object): void {
  if (ROOT_OWNERS.get(root) === owner) {
    ROOT_OWNERS.delete(root);
  }
}

export function resizePdfEmbeds(
  root: ParentNode & Node,
  sourceWidths?: ReadonlyArray<number | null>,
  owner?: object,
): HTMLElement[] {
  const rootOwner = ROOT_OWNERS.get(root);
  if (owner !== undefined && rootOwner !== undefined && rootOwner !== owner) {
    return [];
  }

  const resized: HTMLElement[] = [];
  const elements = findPdfEmbeds(root);
  const canUseSourceWidths = sourceWidths !== undefined && sourceWidths.length === elements.length;

  for (const [index, element] of elements.entries()) {
    if (owner !== undefined) {
      RESIZE_OWNERS.set(element, owner);
    }

    const width = canUseSourceWidths
      ? sourceWidths[index]
      : getRenderedPdfWidth(element);
    if (width === null) {
      clearPdfEmbedSize(element, owner);
      continue;
    }

    element.style.removeProperty(WIDTH_PROPERTY);
    element.style.removeProperty(HEIGHT_PROPERTY);
    const layoutWidth = element.offsetWidth;
    const layoutHeight = element.offsetHeight;
    const scale = calculatePdfScale(width, layoutWidth);
    if (scale === null) {
      clearPdfEmbedSize(element, owner);
      continue;
    }
    if (!Number.isFinite(layoutHeight) || layoutHeight <= 0) {
      clearPdfEmbedSize(element, owner);
      continue;
    }

    element.classList.add(RESIZED_CLASS);
    element.style.setProperty(SCALE_PROPERTY, String(scale));
    element.style.setProperty(WIDTH_PROPERTY, `${layoutWidth * scale}px`);
    element.style.setProperty(HEIGHT_PROPERTY, `${layoutHeight * scale}px`);
    resized.push(element);
  }

  return resized;
}

export function calculatePdfScale(requestedWidth: number, layoutWidth: number): number | null {
  if (
    !Number.isFinite(requestedWidth)
    || requestedWidth <= 0
    || !Number.isFinite(layoutWidth)
    || layoutWidth <= 0
  ) {
    return null;
  }

  const scale = Math.min(1, requestedWidth / layoutWidth);
  return Number.isFinite(scale) && scale > 0 ? scale : null;
}

export function findPdfEmbeds(root: ParentNode & Node): HTMLElement[] {
  const elements: HTMLElement[] = [];

  if (root.nodeType === 1) {
    const rootElement = root as HTMLElement;
    if (rootElement.matches(PDF_EMBED_SELECTOR) && isPdfEmbed(rootElement)) {
      elements.push(rootElement);
    }
  }

  for (const match of Array.from(root.querySelectorAll(PDF_EMBED_SELECTOR))) {
    if (isPdfEmbed(match)) {
      elements.push(match as HTMLElement);
    }
  }

  return elements;
}

function isPdfSource(source: string): boolean {
  return PDF_PATH_PATTERN.test(source);
}

function getPdfSource(element: Element): string | null {
  return element.getAttribute('src') ?? element.getAttribute('data-src');
}

function getRenderedPdfWidth(element: HTMLElement): number | null {
  const widthAttribute = element.getAttribute('width');
  if (widthAttribute !== null) {
    return parsePdfWidth(widthAttribute);
  }

  return parsePdfWidth(element.getAttribute('alt') ?? element.getAttribute('data-alt'));
}
