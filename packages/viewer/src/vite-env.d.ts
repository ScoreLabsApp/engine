/// <reference types="vite/client" />

interface Window {
  gtag?: (...args: unknown[]) => void;
  dataLayer: unknown[];
}

declare module '@mediapipe/tasks-vision' {
  export class FilesetResolver {
    static forVisionTasks(wasmPath: string): Promise<unknown>;
  }
  export class HandLandmarker {
    static createFromOptions(resolver: unknown, options: unknown): Promise<HandLandmarker>;
    detectForVideo(video: HTMLVideoElement, timestamp: number): any;
    close(): void;
  }
}
