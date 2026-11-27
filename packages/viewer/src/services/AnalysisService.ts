import { Score } from '../../models/Score';
import { MusicXMLExporter } from '../exporters/MusicXMLExporter';

const API_URL =
  (import.meta as unknown as { env: { VITE_API_URL?: string } }).env?.VITE_API_URL ||
  (window.location.hostname === 'localhost'
    ? 'http://localhost:3001/api'
    : 'https://scorelabs-lambda.vercel.app/api');

export interface ChordInfo {
  offset: number;
  duration: number;
  name: string;
  pitches: string[];
}

export interface ChordifyResponse {
  success: boolean;
  chord_count: number;
  chords: ChordInfo[];
}

export class AnalysisService {
  /**
   * Calls the backend to chordify a score.
   */
  static async chordify(score: Score, authToken?: string | null): Promise<ChordifyResponse> {
    const xml = MusicXMLExporter.export(score);

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };

      // Chordify is premium-gated server-side, so the JWT is required, not optional.
      if (authToken) {
        headers['Authorization'] = `Bearer ${authToken}`;
      }

      const response = await fetch(`${API_URL}/scores/chordify-xml`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ xml }),
      });

      if (!response.ok) {
        throw new Error(`Failed to chordify: ${response.statusText}`);
      }

      const result = await response.json();
      return result as ChordifyResponse;
    } catch (error) {
      console.error('Error in AnalysisService.chordify:', error);
      throw error;
    }
  }
}
