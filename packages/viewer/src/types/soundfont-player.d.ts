declare module 'soundfont-player' {
  export interface SoundfontInstrument {
    play(midi: number, time?: number, options?: { duration?: number; gain?: number }): void;
    stop(): void;
  }

  export interface InstrumentOptions {
    soundfont?: string;
    format?: 'mp3' | 'ogg';
    destination?: AudioNode;
    nameToUrl?: (name: string, soundfont: string, format: string) => string;
  }

  export function instrument(
    ac: AudioContext,
    name: string,
    options?: InstrumentOptions,
  ): Promise<SoundfontInstrument>;

  const Soundfont: {
    instrument: typeof instrument;
  };

  export default Soundfont;
}
