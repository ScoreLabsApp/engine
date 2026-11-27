import { Placement } from './Placement.js';

export enum Syllabic {
  Single = 'single',
  Begin = 'begin',
  Middle = 'middle',
  End = 'end',
}

export interface Lyric {
  text: string;
  syllabic?: Syllabic;
  isExtension?: boolean;
  placement?: Placement;
  hasHyphen?: boolean;
}
