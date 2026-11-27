import { Score } from '../../models/Score';
import { MusicXMLExporter } from '../exporters/MusicXMLExporter';
import { triggerViewerBlobDownload } from '../utils/fileDownload';

export class MusicXMLService {
  static download(score: Score): void {
    const xml = MusicXMLExporter.export(score);
    const blob = new Blob([xml], { type: 'application/vnd.recordare.musicxml+xml' });
    void triggerViewerBlobDownload(blob, `${score.title || 'score'}.xml`);
  }
}
