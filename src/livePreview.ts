import { ViewPlugin, type EditorView, type ViewUpdate } from '@codemirror/view';
import { editorLivePreviewField } from 'obsidian';

import {
  claimPdfResizeRoot,
  clearPdfEmbedSize,
  findPdfEmbeds,
  releasePdfResizeRoot,
  resizePdfEmbeds,
} from './pdfResize';
import { ResizeObservation } from './resizeObservation';

class PdfResizeLivePreviewView {
  private readonly observer: MutationObserver | null;
  private readonly resizeObserver: ResizeObserver | null;
  private readonly resizeObservation: ResizeObservation;
  private readonly resizeOwner = {};
  private active = true;
  private resizedElements = new Set<HTMLElement>();
  private resizeObserved = false;
  private frameId: number | null = null;

  constructor(private readonly view: EditorView) {
    const window = view.dom.ownerDocument.defaultView;
    const MutationObserverClass = window?.MutationObserver;
    const ResizeObserverClass = window?.ResizeObserver;
    this.observer = MutationObserverClass
      ? new MutationObserverClass(() => this.scheduleApply())
      : null;
    this.resizeObserver = ResizeObserverClass
      ? new ResizeObserverClass(() => {
          this.resizeObserved = true;
          this.scheduleApply();
        })
      : null;
    this.resizeObservation = new ResizeObservation(this.resizeObserver, view.dom);
    claimPdfResizeRoot(view.dom, this.resizeOwner);
    this.observer?.observe(view.dom, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['src', 'data-src', 'alt', 'data-alt', 'width'],
    });
    this.scheduleApply();
  }

  update(update: ViewUpdate): void {
    if (update.docChanged || update.viewportChanged) {
      this.scheduleApply();
    }
  }

  destroy(): void {
    this.active = false;
    this.observer?.disconnect();
    this.resizeObserver?.disconnect();
    this.resizeObservation.clear();
    const window = this.view.dom.ownerDocument.defaultView;
    if (window && this.frameId !== null) {
      window.cancelAnimationFrame(this.frameId);
    }
    this.frameId = null;
    this.clearAll();
    releasePdfResizeRoot(this.view.dom, this.resizeOwner);
  }

  private scheduleApply(): void {
    if (!this.active || this.frameId !== null) {
      return;
    }

    const window = this.view.dom.ownerDocument.defaultView;
    if (!window) {
      this.apply();
      return;
    }

    this.frameId = window.requestAnimationFrame(() => {
      this.frameId = null;
      if (this.active) {
        this.apply();
      }
    });
  }

  private apply(): void {
    if (!this.view.state.field(editorLivePreviewField, false)) {
      this.resizeObservation.sync([]);
      if (this.clearAll()) {
        this.view.requestMeasure();
      }
      return;
    }

    const candidates = findPdfEmbeds(this.view.dom);
    const measuredElements = new Set([...candidates, ...this.resizedElements]);
    const previousLayout = new Map(
      Array.from(measuredElements, element => [element, getResizeLayoutState(element)]),
    );

    this.resizeObservation.sync(candidates);
    const nextElements = new Set(
      resizePdfEmbeds(this.view.dom, undefined, this.resizeOwner),
    );
    for (const element of this.resizedElements) {
      if (!nextElements.has(element)) {
        clearPdfEmbedSize(element, this.resizeOwner);
      }
    }
    this.resizedElements = nextElements;
    const resizeObserved = this.resizeObserved;
    this.resizeObserved = false;

    if (
      resizeObserved
      ||
      Array.from(measuredElements).some(
        element => previousLayout.get(element) !== getResizeLayoutState(element),
      )
    ) {
      this.view.requestMeasure();
    }
  }

  private clearAll(): boolean {
    let layoutChanged = false;
    for (const element of this.resizedElements) {
      const previousLayout = getResizeLayoutState(element);
      clearPdfEmbedSize(element, this.resizeOwner);
      layoutChanged ||= previousLayout !== getResizeLayoutState(element);
    }
    this.resizedElements.clear();
    return layoutChanged;
  }
}

export const pdfResizeLivePreviewExtension = ViewPlugin.fromClass(PdfResizeLivePreviewView);

function getResizeLayoutState(element: HTMLElement): string {
  return [
    element.classList.contains('pdf-resize-embed'),
    element.style.getPropertyValue('--pdf-resize-scale'),
    element.style.getPropertyValue('--pdf-resize-width'),
    element.style.getPropertyValue('--pdf-resize-height'),
  ].join(':');
}
