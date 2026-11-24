declare module 'lamejs' {
  export class Mp3Encoder {
    constructor(channels: number, samplerate: number, kbps: number);
    encodeBuffer(left: Int16Array, right?: Int16Array): Int8Array<ArrayBuffer>;
    flush(): Int8Array<ArrayBuffer>;
  }

  const lamejs: {
    Mp3Encoder: typeof Mp3Encoder;
  };

  export default lamejs;
}
