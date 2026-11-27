import { Score } from '../../models/Score';
import { AudioExporter, ExportMP3Options } from '../exporters/AudioExporter';
import { triggerViewerBlobDownload } from '../utils/fileDownload';

export class Mp3Service {
  static async download(
    score: Score,
    playbackSpeed: number,
    options?: ExportMP3Options,
  ): Promise<void> {
    const blob = await AudioExporter.exportMP3(score, playbackSpeed, options);
    const ext = blob.type === 'audio/mp3' ? 'mp3' : 'wav';
    await triggerViewerBlobDownload(blob, `${score.title || 'score'}.${ext}`);
  }
}
