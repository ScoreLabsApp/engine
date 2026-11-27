export enum OttavaType {
  OttavaAlta = '8va',
  OttavaBassa = '8vb',
  QuindicesimaAlta = '15ma',
  QuindicesimaBassa = '15mb',
  VigesimaSecondaAlta = '22ma',
  VigesimaSecondaBassa = '22mb',
}

export enum OttavaPlacement {
  Start = 'start',
  Stop = 'stop',
  /** A shift over one note (or chord) alone: it starts and stops there. */
  StartStop = 'startStop',
}

export interface Ottava {
  type: OttavaType;
  placement: OttavaPlacement | 'start' | 'stop' | 'startStop';
}
