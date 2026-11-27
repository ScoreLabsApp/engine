export interface Tuplet {
  actual: number; // e.g., 3 in a triplet
  normal: number; // e.g., 2 in a triplet
  type: 'start' | 'stop' | 'middle';
  number?: number; // MusicXML tuplet level/identifier
  placement?: 'above' | 'below';
  bracket?: 'yes' | 'no' | 'auto';
  showNumber?: 'none' | 'actual' | 'both';
  actualDisplay?: number;
  normalDisplay?: number;
}
