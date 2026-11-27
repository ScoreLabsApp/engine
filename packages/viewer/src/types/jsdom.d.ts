declare module 'jsdom' {
  export class JSDOM {
    constructor(html?: string, options?: Record<string, unknown>);
    readonly window: {
      DOMParser: typeof DOMParser;
      Document: typeof Document;
      Element: typeof Element;
      Node: typeof Node;
      [key: string]: unknown;
    };
  }
}
