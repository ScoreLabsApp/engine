/// <reference types="vite/client" />

interface Window {
  gtag?: (...args: unknown[]) => void;
  dataLayer: unknown[];
}

declare module '@mediapipe/tasks-vision' {
  export class FilesetResolver {
    static forVisionTasks(wasmPath: string): Promise<unknown>;
  }
  export interface HandLandmarkerResult {
    landmarks: Array<Array<{ x: number; y: number; z: number }>>;
    worldLandmarks?: Array<Array<{ x: number; y: number; z: number }>>;
    handednesses?: Array<Array<{ categoryName: string; score: number }>>;
    handedness?: Array<Array<{ categoryName: string; score: number }>>;
  }
  export class HandLandmarker {
    static createFromOptions(resolver: unknown, options: unknown): Promise<HandLandmarker>;
    detectForVideo(video: HTMLVideoElement, timestamp: number): HandLandmarkerResult;
    close(): void;
  }
}
