/**
 * The drum vocabulary, and its mapping to and from General MIDI.
 *
 * Deliberately free of imports: the offline script that renders a sample kit
 * needs this table too, and a leaf module is something a plain build script can
 * load without dragging in the score model behind it.
 */

/**
 * Every drum the kit can make a sound for.
 *
 * These are grouped by how they are synthesised rather than by where they sit in
 * a kit: a membrane (drums with a tuned skin), a noise burst shaped by a filter
 * (snares, cymbals, shakers), or a short pitched click (claves, woodblocks).
 */
export enum DrumVoice {
  Kick = 'kick',
  KickTight = 'kick-tight',
  Snare = 'snare',
  SnareElectric = 'snare-electric',
  SideStick = 'side-stick',
  HandClap = 'hand-clap',
  FloorTomLow = 'floor-tom-low',
  FloorTomHigh = 'floor-tom-high',
  TomLow = 'tom-low',
  TomMid = 'tom-mid',
  TomHigh = 'tom-high',
  TomHighest = 'tom-highest',
  HihatClosed = 'hihat-closed',
  HihatPedal = 'hihat-pedal',
  HihatOpen = 'hihat-open',
  Crash = 'crash',
  Crash2 = 'crash-2',
  Ride = 'ride',
  Ride2 = 'ride-2',
  RideBell = 'ride-bell',
  Splash = 'splash',
  ChineseCymbal = 'chinese-cymbal',
  Tambourine = 'tambourine',
  Cowbell = 'cowbell',
  Vibraslap = 'vibraslap',
  BongoHigh = 'bongo-high',
  BongoLow = 'bongo-low',
  CongaMuted = 'conga-muted',
  CongaOpen = 'conga-open',
  CongaLow = 'conga-low',
  TimbaleHigh = 'timbale-high',
  TimbaleLow = 'timbale-low',
  AgogoHigh = 'agogo-high',
  AgogoLow = 'agogo-low',
  Cabasa = 'cabasa',
  Maracas = 'maracas',
  WhistleShort = 'whistle-short',
  WhistleLong = 'whistle-long',
  GuiroShort = 'guiro-short',
  GuiroLong = 'guiro-long',
  Claves = 'claves',
  WoodBlockHigh = 'wood-block-high',
  WoodBlockLow = 'wood-block-low',
  CuicaMuted = 'cuica-muted',
  CuicaOpen = 'cuica-open',
  TriangleMuted = 'triangle-muted',
  TriangleOpen = 'triangle-open',
}

/**
 * The General MIDI percussion map, 35-81.
 *
 * This is the authority whenever a note actually names its drum. Imported scores
 * carry these numbers in `<midi-unpitched>`, so reading them is exact and needs
 * no guessing about what a notehead on a given line was meant to be.
 */
export const GM_PERCUSSION: Record<number, DrumVoice> = {
  35: DrumVoice.KickTight,
  36: DrumVoice.Kick,
  37: DrumVoice.SideStick,
  38: DrumVoice.Snare,
  39: DrumVoice.HandClap,
  40: DrumVoice.SnareElectric,
  41: DrumVoice.FloorTomLow,
  42: DrumVoice.HihatClosed,
  43: DrumVoice.FloorTomHigh,
  44: DrumVoice.HihatPedal,
  45: DrumVoice.TomLow,
  46: DrumVoice.HihatOpen,
  47: DrumVoice.TomMid,
  48: DrumVoice.TomHigh,
  49: DrumVoice.Crash,
  50: DrumVoice.TomHighest,
  51: DrumVoice.Ride,
  52: DrumVoice.ChineseCymbal,
  53: DrumVoice.RideBell,
  54: DrumVoice.Tambourine,
  55: DrumVoice.Splash,
  56: DrumVoice.Cowbell,
  57: DrumVoice.Crash2,
  58: DrumVoice.Vibraslap,
  59: DrumVoice.Ride2,
  60: DrumVoice.BongoHigh,
  61: DrumVoice.BongoLow,
  62: DrumVoice.CongaMuted,
  63: DrumVoice.CongaOpen,
  64: DrumVoice.CongaLow,
  65: DrumVoice.TimbaleHigh,
  66: DrumVoice.TimbaleLow,
  67: DrumVoice.AgogoHigh,
  68: DrumVoice.AgogoLow,
  69: DrumVoice.Cabasa,
  70: DrumVoice.Maracas,
  71: DrumVoice.WhistleShort,
  72: DrumVoice.WhistleLong,
  73: DrumVoice.GuiroShort,
  74: DrumVoice.GuiroLong,
  75: DrumVoice.Claves,
  76: DrumVoice.WoodBlockHigh,
  77: DrumVoice.WoodBlockLow,
  78: DrumVoice.CuicaMuted,
  79: DrumVoice.CuicaOpen,
  80: DrumVoice.TriangleMuted,
  81: DrumVoice.TriangleOpen,
};

/** Reverse lookup, so a drum can be written back out as a GM number. */
export const VOICE_TO_GM: Partial<Record<DrumVoice, number>> = Object.fromEntries(
  Object.entries(GM_PERCUSSION).map(([midi, voice]) => [voice, Number(midi)]),
) as Partial<Record<DrumVoice, number>>;
