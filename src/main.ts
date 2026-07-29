import {
  MarkdownPostProcessorContext,
  MarkdownRenderChild,
  Plugin,
} from 'obsidian';

import { pdfResizeLivePreviewExtension } from './livePreview';
import {
  claimPdfResizeRoot,
  clearPdfEmbedSize,
  findPdfEmbeds,
  parsePdfWidthsFromMarkdown,
  releasePdfResizeRoot,
  resizePdfEmbeds,
} from './pdfResize';

class PdfResizeRenderChild extends MarkdownRenderChild {
  private readonly observer: MutationObserver | null;
  private readonly resizeObserver: ResizeObserver | null;
  private readonly resizeOwner = {};
  private active = false;
  private observedElements = new Set<HTMLElement>();
  private resizedElements: HTMLElement[] = [];
  private frameId: number | null = null;

  constructor(
    containerEl: HTMLElement,
    private readonly sourceWidths: ReadonlyArray<number | null>,
  ) {
    super(containerEl);
    const window = containerEl.ownerDocument.defaultView;
    const MutationObserverClass = window?.MutationObserver;
    const ResizeObserverClass = window?.ResizeObserver;
    this.observer = MutationObserverClass
      ? new MutationObserverClass(() => this.scheduleApply())
      : null;
    this.resizeObserver = ResizeObserverClass
      ? new ResizeObserverClass(() => this.scheduleApply())
      : null;
  }

  onload(): void {
    this.active = true;
    claimPdfResizeRoot(this.containerEl, this.resizeOwner);
    this.observer?.observe(this.containerEl, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['src', 'data-src', 'alt', 'data-alt', 'width'],
    });
    this.scheduleApply();
  }

  onunload(): void {
    this.active = false;
    this.observer?.disconnect();
    this.resizeObserver?.disconnect();
    this.observedElements.clear();
    const window = this.containerEl.ownerDocument.defaultView;
    if (window && this.frameId !== null) {
      window.cancelAnimationFrame(this.frameId);
    }
    this.frameId = null;
    for (const element of this.resizedElements) {
      clearPdfEmbedSize(element, this.resizeOwner);
    }
    this.resizedElements = [];
    releasePdfResizeRoot(this.containerEl, this.resizeOwner);
  }

  private scheduleApply(): void {
    if (!this.active || this.frameId !== null) {
      return;
    }

    const window = this.containerEl.ownerDocument.defaultView;
    if (!window) {
      this.applySize();
      return;
    }

    this.frameId = window.requestAnimationFrame(() => {
      this.frameId = null;
      if (this.active) {
        this.applySize();
      }
    });
  }

  private applySize(): void {
    this.syncObservedElements(findPdfEmbeds(this.containerEl));
    const nextElements = resizePdfEmbeds(
      this.containerEl,
      this.sourceWidths,
      this.resizeOwner,
    );
    const nextSet = new Set(nextElements);
    for (const element of this.resizedElements) {
      if (!nextSet.has(element)) {
        clearPdfEmbedSize(element, this.resizeOwner);
      }
    }
    this.resizedElements = nextElements;
  }

  private syncObservedElements(elements: ReadonlyArray<HTMLElement>): void {
    if (!this.resizeObserver) {
      return;
    }

    const nextElements = new Set(elements);
    for (const element of this.observedElements) {
      if (!nextElements.has(element)) {
        this.resizeObserver.unobserve(element);
      }
    }
    for (const element of nextElements) {
      if (!this.observedElements.has(element)) {
        this.resizeObserver.observe(element);
      }
    }
    this.observedElements = nextElements;
  }
}

export default class PdfResizePlugin extends Plugin {
  onload(): void {
    this.registerEditorExtension(pdfResizeLivePreviewExtension);
    this.registerMarkdownPostProcessor(
      (element: HTMLElement, context: MarkdownPostProcessorContext) => {
        const section = context.getSectionInfo(element);
        const sourceWidths = section ? parsePdfWidthsFromMarkdown(section.text) : [];
        context.addChild(new PdfResizeRenderChild(element, sourceWidths));
      },
    );
  }
}
