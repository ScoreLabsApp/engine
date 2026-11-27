/**
 * Dedicated audio-thread mono PCM capture worklet for ScoreLabs Voice-to-Score.
 *
 * Batches 128-sample render quanta into 2048-sample chunks on the audio thread
 * and transfers them zero-copy to the main thread, preventing dropped frames
 * during React UI updates on iOS Safari and Android WebView.
 */
class PcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._capturing = false;
    this._chunkSize = 2048;
    this._buf = new Float32Array(this._chunkSize);
    this._offset = 0;

    this.port.onmessage = (event) => {
      const msg = event.data;
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'start') {
        this._offset = 0;
        this._capturing = true;
      } else if (msg.type === 'stop') {
        if (this._capturing && this._offset > 0) {
          const tail = this._buf.slice(0, this._offset);
          this.port.postMessage(tail, [tail.buffer]);
        }
        this._offset = 0;
        this._capturing = false;
      }
    };
  }

  process(inputs) {
    if (!this._capturing) return true;
    const input = inputs[0];
    if (!input || input.length === 0) return true;
    const channel = input[0];
    if (!channel || channel.length === 0) return true;

    let readPos = 0;
    while (readPos < channel.length) {
      const space = this._chunkSize - this._offset;
      const take = Math.min(space, channel.length - readPos);
      this._buf.set(channel.subarray(readPos, readPos + take), this._offset);
      this._offset += take;
      readPos += take;

      if (this._offset >= this._chunkSize) {
        const out = this._buf;
        this.port.postMessage(out, [out.buffer]);
        this._buf = new Float32Array(this._chunkSize);
        this._offset = 0;
      }
    }
    return true;
  }
}

registerProcessor('pcm-capture-processor', PcmCaptureProcessor);
