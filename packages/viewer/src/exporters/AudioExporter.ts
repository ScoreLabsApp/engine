import * as Tone from 'tone';

import { AudioPlayer } from '../../audio/AudioPlayer';
import { Score } from '../../models/Score';

export interface ExportMP3Options {
  reverbLevel?: 'low' | 'medium' | 'high';
  playbackEngine?: 'synth' | 'samples';
  humanization?: number;
}

/**
 * AudioExporter provides functionality to export a Score as an MP3 or WAV file.
 */
export class AudioExporter {
  /**
   * Exports the score as an MP3 file (falling back to WAV if encoding fails).
   */
  public static async exportMP3(
    score: Score,
    playbackSpeed: number = 100,
    options: ExportMP3Options = {},
  ): Promise<Blob> {
    const tempPlayer = new AudioPlayer();
    if (options.playbackEngine) tempPlayer.setPlaybackEngine(options.playbackEngine);
    if (options.humanization !== undefined) tempPlayer.setHumanization(options.humanization);
    await tempPlayer.prepare(score, playbackSpeed);
    const duration = tempPlayer.getTotalDuration();
    const partIds = score.parts.map((p) => p.id);

    // Use Tone.Offline to render the score at high speed with full hall reverb and piano decay tail
    const audioBuffer = await Tone.Offline(async ({ transport }) => {
      const offlinePlayer = new AudioPlayer();
      if (options.playbackEngine) offlinePlayer.setPlaybackEngine(options.playbackEngine);
      if (options.humanization !== undefined) offlinePlayer.setHumanization(options.humanization);
      await offlinePlayer.prepare(score, playbackSpeed);
      offlinePlayer.stageScoreParts(score);
      // The export is rendered by a player of its own, so it starts at a flat mix and has
      // to be given the score's desk explicitly — otherwise a file exported from a mixed
      // score comes out sounding nothing like the score does on screen.
      offlinePlayer.applyMixer(score.mixer, partIds);
      if (options.reverbLevel && !score.mixer?.master?.reverb) {
        offlinePlayer.setReverbLevel(options.reverbLevel);
      }
      // Schedule all notes to the offline transport
      offlinePlayer.scheduleTransportEvents(score, 0, false, playbackSpeed, transport);
      transport.start();
    }, duration + 1.5);

    return this.encodeBuffer(audioBuffer as unknown as AudioBuffer);
  }

  private static async encodeBuffer(buffer: AudioBuffer): Promise<Blob> {
    try {
      // Dynamic import to handle non-ESM module if necessary
      const lamejs = await import('lamejs');

      // lamejs might export as a default or as a namespace depending on environment
      const Mp3Encoder = lamejs.Mp3Encoder || (lamejs.default && lamejs.default.Mp3Encoder);

      if (!Mp3Encoder) {
        throw new Error('Mp3Encoder not found in lamejs');
      }

      const channels = buffer.numberOfChannels;
      const sampleRate = buffer.sampleRate;
      const mp3encoder = new Mp3Encoder(channels, sampleRate, 128);
      const mp3Data: BlobPart[] = [];

      const samplesL = buffer.getChannelData(0);
      const samplesR = channels > 1 ? buffer.getChannelData(1) : samplesL;

      // Convert Float32Array to Int16Array as required by lamejs
      const intSamplesL = new Int16Array(samplesL.length);
      const intSamplesR = new Int16Array(samplesR.length);

      for (let i = 0; i < samplesL.length; i++) {
        intSamplesL[i] = Math.max(-32768, Math.min(32767, samplesL[i] * 32768));
        intSamplesR[i] = Math.max(-32768, Math.min(32767, samplesR[i] * 32768));
      }

      const blockSize = 1152;

      for (let i = 0; i < intSamplesL.length; i += blockSize) {
        const left = intSamplesL.subarray(i, i + blockSize);
        const right = intSamplesR.subarray(i, i + blockSize);
        const mp3buf = mp3encoder.encodeBuffer(left, right);
        if (mp3buf.length > 0) mp3Data.push(mp3buf);
      }

      const finish = mp3encoder.flush();
      if (finish.length > 0) mp3Data.push(finish);

      return new Blob(mp3Data, { type: 'audio/mp3' });
    } catch (err) {
      console.error('Failed to encode MP3, falling back to WAV:', err);
      return this.audioBufferToWav(buffer);
    }
  }

  /**
   * Fallback WAV encoder in case MP3 encoding fails or is not supported.
   */
  private static audioBufferToWav(buffer: AudioBuffer): Blob {
    const length = buffer.length * buffer.numberOfChannels * 2 + 44;
    const out = new ArrayBuffer(length);
    const view = new DataView(out);

    // RIFF identifier
    this.writeString(view, 0, 'RIFF');
    // file length
    view.setUint32(4, 36 + buffer.length * buffer.numberOfChannels * 2, true);
    // RIFF type
    this.writeString(view, 8, 'WAVE');
    // format chunk identifier
    this.writeString(view, 12, 'fmt ');
    // format chunk length
    view.setUint32(16, 16, true);
    // sample format (raw)
    view.setUint16(20, 1, true);
    // channel count
    view.setUint16(22, buffer.numberOfChannels, true);
    // sample rate
    view.setUint32(24, buffer.sampleRate, true);
    // byte rate (sample rate * block align)
    view.setUint32(28, buffer.sampleRate * 4, true);
    // block align (channel count * bytes per sample)
    view.setUint16(32, buffer.numberOfChannels * 2, true);
    // bits per sample
    view.setUint16(34, 16, true);
    // data chunk identifier
    this.writeString(view, 36, 'data');
    // data chunk length
    view.setUint32(40, buffer.length * buffer.numberOfChannels * 2, true);

    // Write PCM samples
    let offset = 44;

    for (let i = 0; i < buffer.length; i++) {
      for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
        const s = Math.max(-1, Math.min(1, buffer.getChannelData(channel)[i]));
        view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
        offset += 2;
      }
    }

    return new Blob([out], { type: 'audio/wav' });
  }

  private static writeString(view: DataView, offset: number, string: string) {
    for (let i = 0; i < string.length; i++) {
      view.setUint8(offset + i, string.charCodeAt(i));
    }
  }
}
