import { Score } from '../../models/Score';
import { NoteSelection } from '../hooks/types';

/**
 * Service to generate a vocal guide track using Web Speech API synthesis
 * synchronized with the melody.
 */
export class VocalSynthesisService {
  private static synthesis: SpeechSynthesis = window.speechSynthesis;
  private static isSpeaking: boolean = false;
  private static currentUtterances: Set<SpeechSynthesisUtterance> = new Set();

  static async play(
    score: Score,
    selection: NoteSelection[],
    playbackSpeed: number = 100,
    onComplete?: () => void,
  ) {
    if (this.isSpeaking) {
      this.stop();
    }

    const targetPartIndex = selection.length > 0 ? selection[0].partIndex : 0;
    const part = score.parts[targetPartIndex];
    if (!part) return;

    this.isSpeaking = true;

    const bpm = score.bpm || 120;
    const msPerQuarter = 60000 / (bpm * (playbackSpeed / 100));

    // For simplicity, we play from the beginning of the staff or from the first selection
    const startMeasure = selection.length > 0 ? selection[0].measureIndex : 0;

    // We need to synchronize with the AudioPlayer if possible,
    // but for now let's just run it independently as a "Preview".

    for (let mIdx = startMeasure; mIdx < part.staves[0].measures.length; mIdx++) {
      if (!this.isSpeaking) break;

      const measure = part.staves[0].measures[mIdx];
      const voice = measure.voices[0] || [];

      for (const noteSet of voice) {
        if (!this.isSpeaking) break;

        const durVal = noteSet.getDurationValue();
        const durMs = durVal * msPerQuarter;

        const lyrics = noteSet.allLyrics;
        const lyricText =
          lyrics.length > 0 ? (typeof lyrics[0] === 'string' ? lyrics[0] : lyrics[0].text) : 'la';

        if (!noteSet.isRest) {
          const utterance = new SpeechSynthesisUtterance(lyricText);

          if (noteSet.pitch) {
            const midi = noteSet.pitch.midiNumber;
            // Map MIDI 48 (C3) to 0.5, 84 (C6) to 2.0
            const p = Math.max(0.1, Math.min(2.0, (midi - 50) / 20 + 0.5));
            utterance.pitch = p;
          }

          utterance.rate = 1.2; // Slightly faster for responsiveness
          utterance.volume = 1.0;

          this.currentUtterances.add(utterance);
          utterance.onend = () => this.currentUtterances.delete(utterance);

          this.synthesis.speak(utterance);
        }

        await new Promise((resolve) => setTimeout(resolve, durMs));
      }
    }

    this.isSpeaking = false;
    if (onComplete) onComplete();
  }

  static stop() {
    this.isSpeaking = false;
    this.synthesis.cancel();
    this.currentUtterances.clear();
  }
}
