import { describe, expect, it } from 'vitest';

import {
  MAX_PDF_WIDTH,
  MIN_PDF_WIDTH,
  calculatePdfScale,
  claimPdfResizeRoot,
  clearPdfEmbedSize,
  isPdfEmbed,
  parsePdfWidth,
  parsePdfWidthsFromMarkdown,
  releasePdfResizeRoot,
  resizePdfEmbeds,
} from '../src/pdfResize';

function createEmbed(attributes: Record<string, string>): HTMLSpanElement {
  const embed = document.createElement('span');
  Object.defineProperty(embed, 'offsetWidth', {
    configurable: true,
    value: 1000,
  });
  Object.defineProperty(embed, 'offsetHeight', {
    configurable: true,
    value: 800,
  });
  embed.classList.add('internal-embed');
  for (const [name, value] of Object.entries(attributes)) {
    embed.setAttribute(name, value);
  }
  const page = document.createElement('div');
  page.classList.add('page');
  page.append(document.createElement('div'));
  embed.append(page);
  return embed;
}

describe('parsePdfWidth', () => {
  it('accepts integer pixel widths inside the supported range', () => {
    expect(parsePdfWidth('500')).toBe(500);
    expect(parsePdfWidth(String(MIN_PDF_WIDTH))).toBe(MIN_PDF_WIDTH);
    expect(parsePdfWidth(String(MAX_PDF_WIDTH))).toBe(MAX_PDF_WIDTH);
  });

  it.each(['1', '10', '99'])('clamps requested width %s to the 100px compatibility floor', value => {
    expect(parsePdfWidth(value)).toBe(MIN_PDF_WIDTH);
  });

  it.each([
    null,
    undefined,
    '',
    '0',
    '-1',
    '4097',
    '1e3',
    'Infinity',
    '10%',
    '500%',
    '500x700',
    ' 500',
    '500 ',
    '500;color:red',
    '<style>body{display:none}</style>',
  ])('rejects unsafe or unsupported width token %s', value => {
    expect(parsePdfWidth(value)).toBeNull();
  });
});

describe('isPdfEmbed', () => {
  it('recognizes PDF paths case-insensitively, including query and fragment suffixes', () => {
    const embed = createEmbed({ src: 'Documents/Guide.PDF#page=2' });

    expect(isPdfEmbed(embed)).toBe(true);
  });

  it('does not treat non-PDF embeds as PDF files', () => {
    const embed = createEmbed({ src: 'Documents/pdf-notes.md' });

    expect(isPdfEmbed(embed)).toBe(false);
  });
});

describe('parsePdfWidthsFromMarkdown', () => {
  it('extracts PDF widths in source order', () => {
    expect(
      parsePdfWidthsFromMarkdown(
        '![[Documents/First file.pdf|500]]\n![[Photo.png|300]]\n![[Second.PDF#page=2|720]]',
      ),
    ).toEqual([500, 720]);
  });

  it('keeps invalid and missing PDF widths as default-size entries', () => {
    expect(
      parsePdfWidthsFromMarkdown(
        '![[Default.pdf]]\n![[Unsafe.pdf|500%]]\n![[Too-large.pdf|4097]]',
      ),
    ).toEqual([null, null, null]);
  });

  it('rejects oversized markdown sections', () => {
    expect(parsePdfWidthsFromMarkdown(`![[Guide.pdf|500]]${'x'.repeat(100_000)}`)).toEqual([]);
  });
});

describe('calculatePdfScale', () => {
  it('scales down to the requested visual width', () => {
    expect(calculatePdfScale(400, 1000)).toBe(0.4);
    expect(calculatePdfScale(500, 1000)).toBe(0.5);
  });

  it('does not enlarge a PDF beyond its available layout width', () => {
    expect(calculatePdfScale(500, 300)).toBe(1);
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])(
    'rejects invalid layout width %s',
    layoutWidth => {
      expect(calculatePdfScale(400, layoutWidth)).toBeNull();
    },
  );

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])(
    'rejects invalid requested width %s',
    requestedWidth => {
      expect(calculatePdfScale(requestedWidth, 1000)).toBeNull();
    },
  );
});

describe('resizePdfEmbeds', () => {
  it('resizes only PDF embeds with a valid numeric alias', () => {
    const root = document.createElement('div');
    const pdf = createEmbed({ src: 'Guide.pdf', alt: '500' });
    const image = createEmbed({ src: 'Photo.png', alt: '300' });
    const defaultPdf = createEmbed({ src: 'Default.pdf' });
    pdf.append(document.createElement('iframe'));
    root.append(pdf, image, defaultPdf);

    const resized = resizePdfEmbeds(root);

    expect(resized).toEqual([pdf]);
    expect(pdf.classList.contains('pdf-resize-embed')).toBe(true);
    expect(pdf.style.getPropertyValue('--pdf-resize-scale')).toBe('0.5');
    expect(pdf.style.getPropertyValue('--pdf-resize-width')).toBe('500px');
    expect(pdf.style.getPropertyValue('--pdf-resize-height')).toBe('400px');
    expect(pdf.style.getPropertyValue('--pdf-resize-unused-height')).toBe('');
    expect(image.classList.contains('pdf-resize-embed')).toBe(false);
    expect(defaultPdf.classList.contains('pdf-resize-embed')).toBe(false);
  });

  it('supports data-src and data-alt attributes', () => {
    const root = document.createElement('div');
    root.append(createEmbed({ 'data-src': 'Guide.pdf', 'data-alt': '640' }));

    const [pdf] = resizePdfEmbeds(root);

    expect(pdf.style.getPropertyValue('--pdf-resize-scale')).toBe('0.64');
    expect(pdf.style.getPropertyValue('--pdf-resize-width')).toBe('640px');
    expect(pdf.style.getPropertyValue('--pdf-resize-height')).toBe('512px');
  });

  it('uses the native width attribute emitted by Obsidian PDF embeds', () => {
    const root = document.createElement('div');
    root.append(createEmbed({ src: 'Guide.pdf', width: '500' }));

    const [pdf] = resizePdfEmbeds(root);

    expect(pdf.classList.contains('pdf-resize-embed')).toBe(true);
    expect(pdf.style.getPropertyValue('--pdf-resize-scale')).toBe('0.5');
  });

  it('clamps a small native PDF width to the 100px compatibility floor', () => {
    const root = document.createElement('div');
    root.append(createEmbed({ src: 'Guide.pdf', width: '10' }));

    const [pdf] = resizePdfEmbeds(root);

    expect(pdf.style.getPropertyValue('--pdf-resize-scale')).toBe('0.1');
  });

  it('rejects an unsafe native width attribute without falling back to another attribute', () => {
    const root = document.createElement('div');
    const pdf = createEmbed({ src: 'Guide.pdf', width: '500%', alt: '500' });
    root.append(pdf);

    expect(resizePdfEmbeds(root)).toEqual([]);
    expect(pdf.classList.contains('pdf-resize-embed')).toBe(false);
  });

  it('uses widths parsed from markdown when Obsidian omits PDF alt attributes', () => {
    const root = document.createElement('div');
    const first = createEmbed({ src: 'First.pdf' });
    const second = createEmbed({ src: 'Second.pdf' });
    root.append(first, second);

    const resized = resizePdfEmbeds(root, [500, 720]);

    expect(resized).toEqual([first, second]);
    expect(first.style.getPropertyValue('--pdf-resize-scale')).toBe('0.5');
    expect(second.style.getPropertyValue('--pdf-resize-scale')).toBe('0.72');
  });

  it('recalculates dimensions when the available layout shrinks and grows', () => {
    const root = document.createElement('div');
    const pdf = createEmbed({ src: 'Guide.pdf', alt: '500' });
    root.append(pdf);

    resizePdfEmbeds(root);
    expect(pdf.style.getPropertyValue('--pdf-resize-width')).toBe('500px');
    expect(pdf.style.getPropertyValue('--pdf-resize-height')).toBe('400px');

    Object.defineProperty(pdf, 'offsetWidth', {
      configurable: true,
      value: 300,
    });
    Object.defineProperty(pdf, 'offsetHeight', {
      configurable: true,
      value: 240,
    });
    resizePdfEmbeds(root);
    expect(pdf.style.getPropertyValue('--pdf-resize-width')).toBe('300px');
    expect(pdf.style.getPropertyValue('--pdf-resize-height')).toBe('240px');

    Object.defineProperty(pdf, 'offsetWidth', {
      configurable: true,
      value: 1000,
    });
    Object.defineProperty(pdf, 'offsetHeight', {
      configurable: true,
      value: 800,
    });
    resizePdfEmbeds(root);
    expect(pdf.style.getPropertyValue('--pdf-resize-width')).toBe('500px');
    expect(pdf.style.getPropertyValue('--pdf-resize-height')).toBe('400px');
  });

  it('handles an asynchronously added PDF embed as the root element', () => {
    const pdf = createEmbed({ src: 'Guide.pdf', alt: '500' });

    expect(resizePdfEmbeds(pdf)).toEqual([pdf]);
    expect(pdf.style.getPropertyValue('--pdf-resize-scale')).toBe('0.5');
  });

  it('applies scaling before PDF.js populates page placeholders', () => {
    const pdf = createEmbed({ src: 'Guide.pdf', width: '500' });
    pdf.querySelector('.page')?.replaceChildren();

    expect(resizePdfEmbeds(pdf)).toEqual([pdf]);
    expect(pdf.classList.contains('pdf-resize-embed')).toBe(true);
    expect(pdf.style.getPropertyValue('--pdf-resize-scale')).toBe('0.5');
  });

  it('is idempotent and clears stale resize state when input becomes invalid', () => {
    const root = document.createElement('div');
    const pdf = createEmbed({ src: 'Guide.pdf', alt: '500' });
    root.append(pdf);

    resizePdfEmbeds(root);
    resizePdfEmbeds(root);

    expect(pdf.className).toBe('internal-embed pdf-resize-embed');

    pdf.setAttribute('alt', '500%');
    expect(resizePdfEmbeds(root)).toEqual([]);
    expect(pdf.className).toBe('internal-embed');
    expect(pdf.style.getPropertyValue('--pdf-resize-scale')).toBe('');
    expect(pdf.style.getPropertyValue('--pdf-resize-width')).toBe('');
    expect(pdf.style.getPropertyValue('--pdf-resize-height')).toBe('');
    expect(pdf.style.getPropertyValue('--pdf-resize-unused-height')).toBe('');
  });

  it('removes plugin-owned styling during lifecycle cleanup', () => {
    const root = document.createElement('div');
    root.append(createEmbed({ src: 'Guide.pdf', alt: '500' }));
    const [pdf] = resizePdfEmbeds(root);

    clearPdfEmbedSize(pdf);

    expect(pdf.classList.contains('pdf-resize-embed')).toBe(false);
    expect(pdf.style.getPropertyValue('--pdf-resize-scale')).toBe('');
    expect(pdf.style.getPropertyValue('--pdf-resize-width')).toBe('');
    expect(pdf.style.getPropertyValue('--pdf-resize-height')).toBe('');
    expect(pdf.style.getPropertyValue('--pdf-resize-unused-height')).toBe('');
  });

  it('does not let an old render lifecycle clear styling owned by a newer one', () => {
    const pdf = createEmbed({ src: 'Guide.pdf', width: '500' });
    const oldOwner = {};
    const newOwner = {};

    resizePdfEmbeds(pdf, undefined, oldOwner);
    resizePdfEmbeds(pdf, undefined, newOwner);
    clearPdfEmbedSize(pdf, oldOwner);

    expect(pdf.classList.contains('pdf-resize-embed')).toBe(true);
    expect(pdf.style.getPropertyValue('--pdf-resize-scale')).toBe('0.5');

    clearPdfEmbedSize(pdf, newOwner);

    expect(pdf.classList.contains('pdf-resize-embed')).toBe(false);
    expect(pdf.style.getPropertyValue('--pdf-resize-scale')).toBe('');
  });

  it('does not let a stale render lifecycle reapply after a newer root owner takes over', () => {
    const root = document.createElement('div');
    const pdf = createEmbed({ src: 'Guide.pdf', width: '500' });
    const oldOwner = {};
    const newOwner = {};
    root.append(pdf);

    claimPdfResizeRoot(root, oldOwner);
    resizePdfEmbeds(root, [500], oldOwner);
    claimPdfResizeRoot(root, newOwner);
    resizePdfEmbeds(root, [720], newOwner);

    expect(resizePdfEmbeds(root, [400], oldOwner)).toEqual([]);
    expect(pdf.style.getPropertyValue('--pdf-resize-scale')).toBe('0.72');

    releasePdfResizeRoot(root, oldOwner);
    expect(resizePdfEmbeds(root, [400], oldOwner)).toEqual([]);

    releasePdfResizeRoot(root, newOwner);
  });
});
