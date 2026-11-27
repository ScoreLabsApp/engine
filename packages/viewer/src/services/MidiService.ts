import { Score } from '../../models/Score';
import { MIDIExporter } from '../exporters/MIDIExporter';
import { triggerViewerBlobDownload } from '../utils/fileDownload';

export class MidiService {
  static async download(score: Score): Promise<void> {
    const midiBytes = await MIDIExporter.export(score);
    const blob = new Blob([new Uint8Array(midiBytes)], { type: 'audio/midi' });
    await triggerViewerBlobDownload(blob, `${score.title || 'score'}.mid`);
  }
}
