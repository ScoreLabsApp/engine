export enum Dynamic {
  // Extreme quiet
  PPPPPP = 'pppppp',
  PPPPP = 'ppppp',
  PPPP = 'pppp',
  PPP = 'ppp',
  PP = 'pp',
  P = 'p',
  MP = 'mp',
  MF = 'mf',
  F = 'f',
  FF = 'ff',
  FFF = 'fff',
  FFFF = 'ffff',
  FFFFF = 'fffff',
  FFFFFF = 'ffffff',

  // Sforzando / Accents
  SF = 'sf',
  SFZ = 'sfz',
  SFFZ = 'sffz',
  FZ = 'fz',
  RF = 'rf',
  RFZ = 'rfz',

  // Attack-drop & combined sudden-change dynamics (Behind Bars pp. 101-103)
  FP = 'fp',
  PF = 'pf',
  MFP = 'mfp',
  FZP = 'fzp',
  SFP = 'sfp',
  SFPP = 'sfpp',

  // Niente
  N = 'n',

  // Legacy / internal
  PEDAL_DOWN = 'pedal_down',
}
