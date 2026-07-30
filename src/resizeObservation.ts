export class ResizeObservation {
  private observedElements = new Set<HTMLElement>();

  constructor(
    private readonly observer: ResizeObserver | null,
    root: HTMLElement,
  ) {
    this.observer?.observe(root);
  }

  sync(elements: ReadonlyArray<HTMLElement>): void {
    if (!this.observer) {
      return;
    }

    const nextElements = new Set(elements);
    for (const element of this.observedElements) {
      if (!nextElements.has(element)) {
        this.observer.unobserve(element);
      }
    }
    for (const element of nextElements) {
      if (!this.observedElements.has(element)) {
        this.observer.observe(element);
      }
    }
    this.observedElements = nextElements;
  }

  clear(): void {
    this.observedElements.clear();
  }
}
