import { Clef } from '../types/Clef.js';
import { InstrumentFamily } from '../types/InstrumentFamily.js';
import { InstrumentPreset } from '../types/InstrumentPreset.js';

export class Instrument {
  constructor(
    public readonly key: string,
    public readonly midiProgram: number,
    public readonly sound: string,
    public readonly family: InstrumentFamily,
    public readonly transposition: number = 0,
    public readonly staffCount: number = 1,
    public readonly preferredClefs: Clef[] = [Clef.Treble],
    public readonly lineCount: number = 5,
    private _language: string = 'en',
  ) {}

  get name(): string {
    const lang = this._language as keyof typeof TRANSLATED_INSTRUMENT_NAMES;
    const translations = TRANSLATED_INSTRUMENT_NAMES[lang] || TRANSLATED_INSTRUMENT_NAMES.en;
    const presetKey = this.sound as InstrumentPreset;
    return translations[presetKey]?.name || this.key;
  }

  get shortName(): string {
    const lang = this._language as keyof typeof TRANSLATED_INSTRUMENT_NAMES;
    const translations = TRANSLATED_INSTRUMENT_NAMES[lang] || TRANSLATED_INSTRUMENT_NAMES.en;
    const presetKey = this.sound as InstrumentPreset;
    return translations[presetKey]?.shortName || this.key.substring(0, 3) + '.';
  }

  withLanguage(language: string): Instrument {
    return new Instrument(
      this.key,
      this.midiProgram,
      this.sound,
      this.family,
      this.transposition,
      this.staffCount,
      this.preferredClefs,
      this.lineCount,
      language,
    );
  }

  // To ensure JSON.stringify includes name and shortName for backward compatibility
  toJSON() {
    return {
      key: this.key,
      name: this.name,
      shortName: this.shortName,
      midiProgram: this.midiProgram,
      sound: this.sound,
      family: this.family,
      transposition: this.transposition,
      staffCount: this.staffCount,
      preferredClefs: this.preferredClefs,
      lineCount: this.lineCount,
    };
  }

  static fromJSON(data: Record<string, unknown> | Instrument | null | undefined): Instrument {
    if (!data) return PRESET_INSTRUMENTS[InstrumentPreset.Piano];
    // If it's already an instance, return it
    if (data instanceof Instrument) return data;

    const d = data as Record<string, unknown>;

    return new Instrument(
      (d.key as string) || (d.sound as string) || 'piano',
      (d.midiProgram as number) ?? 0,
      (d.sound as string) || 'piano',
      (d.family as InstrumentFamily) || InstrumentFamily.Voice,
      (d.transposition as number) ?? 0,
      (d.staffCount as number) ?? 1,
      (d.preferredClefs as Clef[]) || [Clef.Treble],
      (d.lineCount as number) ?? 5,
      (d.language as string) || 'en',
    );
  }
}

export const PRESET_INSTRUMENTS: Record<string, Instrument> = {
  // Keyboards
  [InstrumentPreset.Piano]: new Instrument(
    InstrumentPreset.Piano,
    0,
    InstrumentPreset.Piano,
    InstrumentFamily.Keyboard,
    0,
    2,
    [Clef.Treble, Clef.Bass],
  ),
  [InstrumentPreset.Harpsichord]: new Instrument(
    InstrumentPreset.Harpsichord,
    6,
    InstrumentPreset.Harpsichord,
    InstrumentFamily.Keyboard,
    0,
    2,
    [Clef.Treble, Clef.Bass],
  ),
  [InstrumentPreset.Organ]: new Instrument(
    InstrumentPreset.Organ,
    19,
    InstrumentPreset.Organ,
    InstrumentFamily.Keyboard,
    0,
    3,
    [Clef.Treble, Clef.Bass, Clef.Bass],
  ),
  [InstrumentPreset.ElectricPiano]: new Instrument(
    InstrumentPreset.ElectricPiano,
    4,
    InstrumentPreset.ElectricPiano,
    InstrumentFamily.Keyboard,
    0,
    2,
    [Clef.Treble, Clef.Bass],
  ),
  [InstrumentPreset.Celesta]: new Instrument(
    InstrumentPreset.Celesta,
    8,
    InstrumentPreset.Celesta,
    InstrumentFamily.Keyboard,
    12,
    2,
    [Clef.Treble, Clef.Bass],
  ),

  // Strings
  [InstrumentPreset.Violin]: new Instrument(
    InstrumentPreset.Violin,
    40,
    InstrumentPreset.Violin,
    InstrumentFamily.String,
    0,
    1,
    [Clef.Treble],
  ),
  [InstrumentPreset.Viola]: new Instrument(
    InstrumentPreset.Viola,
    41,
    InstrumentPreset.Viola,
    InstrumentFamily.String,
    0,
    1,
    [Clef.Alto],
  ),
  [InstrumentPreset.Cello]: new Instrument(
    InstrumentPreset.Cello,
    42,
    InstrumentPreset.Cello,
    InstrumentFamily.String,
    0,
    1,
    [Clef.Bass],
  ),
  [InstrumentPreset.DoubleBass]: new Instrument(
    InstrumentPreset.DoubleBass,
    43,
    InstrumentPreset.DoubleBass,
    InstrumentFamily.String,
    -12,
    1,
    [Clef.Bass],
  ),
  [InstrumentPreset.Harp]: new Instrument(
    InstrumentPreset.Harp,
    46,
    InstrumentPreset.Harp,
    InstrumentFamily.String,
    0,
    2,
    [Clef.Treble, Clef.Bass],
  ),
  [InstrumentPreset.Guitar]: new Instrument(
    InstrumentPreset.Guitar,
    24,
    InstrumentPreset.Guitar,
    InstrumentFamily.String,
    0,
    1,
    [Clef.Treble8vaBassa, Clef.Treble, Clef.Tab],
  ),
  [InstrumentPreset.ElectricGuitar]: new Instrument(
    InstrumentPreset.ElectricGuitar,
    27,
    InstrumentPreset.ElectricGuitar,
    InstrumentFamily.String,
    0,
    1,
    [Clef.Treble8vaBassa, Clef.Treble, Clef.Tab],
  ),
  [InstrumentPreset.Bass]: new Instrument(
    InstrumentPreset.Bass,
    32,
    InstrumentPreset.Bass,
    InstrumentFamily.String,
    0,
    1,
    [Clef.Bass, Clef.Bass8vaBassa, Clef.Tab],
  ),
  [InstrumentPreset.Ukulele]: new Instrument(
    InstrumentPreset.Ukulele,
    24,
    InstrumentPreset.Ukulele,
    InstrumentFamily.String,
    0,
    1,
    [Clef.Treble, Clef.Tab],
  ),
  [InstrumentPreset.Banjo]: new Instrument(
    InstrumentPreset.Banjo,
    105,
    InstrumentPreset.Banjo,
    InstrumentFamily.String,
    0,
    1,
    [Clef.Treble, Clef.Tab],
  ),
  [InstrumentPreset.Mandolin]: new Instrument(
    InstrumentPreset.Mandolin,
    104,
    InstrumentPreset.Mandolin,
    InstrumentFamily.String,
    0,
    1,
    [Clef.Treble, Clef.Tab],
  ),

  // Woodwinds
  [InstrumentPreset.Piccolo]: new Instrument(
    InstrumentPreset.Piccolo,
    72,
    InstrumentPreset.Piccolo,
    InstrumentFamily.Woodwind,
    12,
    1,
    [Clef.Treble],
  ),
  [InstrumentPreset.Flute]: new Instrument(
    InstrumentPreset.Flute,
    73,
    InstrumentPreset.Flute,
    InstrumentFamily.Woodwind,
    0,
    1,
    [Clef.Treble],
  ),
  [InstrumentPreset.Oboe]: new Instrument(
    InstrumentPreset.Oboe,
    68,
    InstrumentPreset.Oboe,
    InstrumentFamily.Woodwind,
    0,
    1,
    [Clef.Treble],
  ),
  [InstrumentPreset.Clarinet]: new Instrument(
    InstrumentPreset.Clarinet,
    71,
    InstrumentPreset.Clarinet,
    InstrumentFamily.Woodwind,
    -2,
    1,
    [Clef.Treble],
  ),
  [InstrumentPreset.Bassoon]: new Instrument(
    InstrumentPreset.Bassoon,
    70,
    InstrumentPreset.Bassoon,
    InstrumentFamily.Woodwind,
    0,
    1,
    [Clef.Bass],
  ),
  [InstrumentPreset.AltoSax]: new Instrument(
    InstrumentPreset.AltoSax,
    65,
    InstrumentPreset.AltoSax,
    InstrumentFamily.Woodwind,
    -9,
    1,
    [Clef.Treble],
  ),
  [InstrumentPreset.TenorSax]: new Instrument(
    InstrumentPreset.TenorSax,
    66,
    InstrumentPreset.TenorSax,
    InstrumentFamily.Woodwind,
    -14,
    1,
    [Clef.Treble],
  ),
  [InstrumentPreset.BaritoneSax]: new Instrument(
    InstrumentPreset.BaritoneSax,
    67,
    InstrumentPreset.BaritoneSax,
    InstrumentFamily.Woodwind,
    -21,
    1,
    [Clef.Treble],
  ),
  [InstrumentPreset.Recorder]: new Instrument(
    InstrumentPreset.Recorder,
    74,
    InstrumentPreset.Recorder,
    InstrumentFamily.Woodwind,
    0,
    1,
    [Clef.Treble],
  ),

  // Brass
  [InstrumentPreset.Trumpet]: new Instrument(
    InstrumentPreset.Trumpet,
    56,
    InstrumentPreset.Trumpet,
    InstrumentFamily.Brass,
    -2,
    1,
    [Clef.Treble],
  ),
  [InstrumentPreset.FrenchHorn]: new Instrument(
    InstrumentPreset.FrenchHorn,
    60,
    InstrumentPreset.FrenchHorn,
    InstrumentFamily.Brass,
    -7,
    1,
    [Clef.Treble],
  ),
  [InstrumentPreset.Trombone]: new Instrument(
    InstrumentPreset.Trombone,
    57,
    InstrumentPreset.Trombone,
    InstrumentFamily.Brass,
    0,
    1,
    [Clef.Bass],
  ),
  [InstrumentPreset.Tuba]: new Instrument(
    InstrumentPreset.Tuba,
    58,
    InstrumentPreset.Tuba,
    InstrumentFamily.Brass,
    0,
    1,
    [Clef.Bass],
  ),

  // Percussion
  [InstrumentPreset.Drums]: new Instrument(
    InstrumentPreset.Drums,
    118,
    InstrumentPreset.Drums,
    InstrumentFamily.Percussion,
    0,
    1,
    [Clef.Percussion],
    5,
  ),
  [InstrumentPreset.Timpani]: new Instrument(
    InstrumentPreset.Timpani,
    47,
    InstrumentPreset.Timpani,
    InstrumentFamily.Percussion,
    0,
    1,
    [Clef.Bass],
  ),
  [InstrumentPreset.Xylophone]: new Instrument(
    InstrumentPreset.Xylophone,
    13,
    InstrumentPreset.Xylophone,
    InstrumentFamily.Percussion,
    12,
    1,
    [Clef.Treble],
  ),
  [InstrumentPreset.Marimba]: new Instrument(
    InstrumentPreset.Marimba,
    12,
    InstrumentPreset.Marimba,
    InstrumentFamily.Percussion,
    0,
    2,
    [Clef.Treble, Clef.Bass],
  ),
  [InstrumentPreset.Vibraphone]: new Instrument(
    InstrumentPreset.Vibraphone,
    11,
    InstrumentPreset.Vibraphone,
    InstrumentFamily.Percussion,
    0,
    1,
    [Clef.Treble],
  ),
  [InstrumentPreset.Glockenspiel]: new Instrument(
    InstrumentPreset.Glockenspiel,
    9,
    InstrumentPreset.Glockenspiel,
    InstrumentFamily.Percussion,
    24,
    1,
    [Clef.Treble],
  ),

  // Single-instrument unpitched percussion: one line, percussion clef, ordinary noteheads
  // (Gould, "Stave allocation for percussion"). What each note sounds is in
  // `SINGLE_LINE_PERCUSSION_MAPS`; the program is unused, the part playing on the drum channel.
  [InstrumentPreset.SnareDrum]: new Instrument(
    InstrumentPreset.SnareDrum,
    118,
    InstrumentPreset.SnareDrum,
    InstrumentFamily.Percussion,
    0,
    1,
    [Clef.Percussion],
    1,
  ),
  [InstrumentPreset.BassDrum]: new Instrument(
    InstrumentPreset.BassDrum,
    118,
    InstrumentPreset.BassDrum,
    InstrumentFamily.Percussion,
    0,
    1,
    [Clef.Percussion],
    1,
  ),
  [InstrumentPreset.Cymbals]: new Instrument(
    InstrumentPreset.Cymbals,
    118,
    InstrumentPreset.Cymbals,
    InstrumentFamily.Percussion,
    0,
    1,
    [Clef.Percussion],
    1,
  ),
  [InstrumentPreset.SuspendedCymbal]: new Instrument(
    InstrumentPreset.SuspendedCymbal,
    118,
    InstrumentPreset.SuspendedCymbal,
    InstrumentFamily.Percussion,
    0,
    1,
    [Clef.Percussion],
    1,
  ),
  [InstrumentPreset.Triangle]: new Instrument(
    InstrumentPreset.Triangle,
    118,
    InstrumentPreset.Triangle,
    InstrumentFamily.Percussion,
    0,
    1,
    [Clef.Percussion],
    1,
  ),
  [InstrumentPreset.Tambourine]: new Instrument(
    InstrumentPreset.Tambourine,
    118,
    InstrumentPreset.Tambourine,
    InstrumentFamily.Percussion,
    0,
    1,
    [Clef.Percussion],
    1,
  ),
  // Two blocks, high and low, so two lines: one block to each.
  [InstrumentPreset.WoodBlock]: new Instrument(
    InstrumentPreset.WoodBlock,
    118,
    InstrumentPreset.WoodBlock,
    InstrumentFamily.Percussion,
    0,
    1,
    [Clef.Percussion],
    2,
  ),

  // Vocals
  [InstrumentPreset.Soprano]: new Instrument(
    InstrumentPreset.Soprano,
    52,
    InstrumentPreset.Soprano,
    InstrumentFamily.Voice,
    0,
    1,
    [Clef.Treble],
  ),
  [InstrumentPreset.MezzoSoprano]: new Instrument(
    InstrumentPreset.MezzoSoprano,
    52,
    InstrumentPreset.MezzoSoprano,
    InstrumentFamily.Voice,
    0,
    1,
    [Clef.Treble],
  ),
  [InstrumentPreset.Alto]: new Instrument(
    InstrumentPreset.Alto,
    52,
    InstrumentPreset.Alto,
    InstrumentFamily.Voice,
    0,
    1,
    [Clef.Treble],
  ),
  [InstrumentPreset.Tenor]: new Instrument(
    InstrumentPreset.Tenor,
    52,
    InstrumentPreset.Tenor,
    InstrumentFamily.Voice,
    0,
    1,
    [Clef.Treble8vaBassa],
  ),
  [InstrumentPreset.BaritoneVoice]: new Instrument(
    InstrumentPreset.BaritoneVoice,
    52,
    InstrumentPreset.BaritoneVoice,
    InstrumentFamily.Voice,
    0,
    1,
    [Clef.Bass],
  ),
  [InstrumentPreset.BassVoice]: new Instrument(
    InstrumentPreset.BassVoice,
    52,
    InstrumentPreset.BassVoice,
    InstrumentFamily.Voice,
    0,
    1,
    [Clef.Bass],
  ),
  [InstrumentPreset.Voice]: new Instrument(
    InstrumentPreset.Voice,
    54,
    InstrumentPreset.Voice,
    InstrumentFamily.Voice,
    0,
    1,
    [Clef.Treble],
  ),

  [InstrumentPreset.BassClarinet]: new Instrument(
    InstrumentPreset.BassClarinet,
    71,
    InstrumentPreset.BassClarinet,
    InstrumentFamily.Woodwind,
    -14,
    1,
    [Clef.Treble],
  ),
  [InstrumentPreset.Accordion]: new Instrument(
    InstrumentPreset.Accordion,
    21,
    InstrumentPreset.Accordion,
    InstrumentFamily.Keyboard,
    0,
    2,
    [Clef.Treble, Clef.Bass],
  ),
  [InstrumentPreset.Harmonica]: new Instrument(
    InstrumentPreset.Harmonica,
    22,
    InstrumentPreset.Harmonica,
    InstrumentFamily.Woodwind,
    0,
    1,
    [Clef.Treble],
  ),

  // Synths
  [InstrumentPreset.SynthLead]: new Instrument(
    InstrumentPreset.SynthLead,
    80,
    InstrumentPreset.SynthLead,
    InstrumentFamily.Synth,
    0,
    1,
    [Clef.Treble],
  ),
  [InstrumentPreset.SynthPad]: new Instrument(
    InstrumentPreset.SynthPad,
    89,
    InstrumentPreset.SynthPad,
    InstrumentFamily.Synth,
    0,
    2,
    [Clef.Treble, Clef.Bass],
  ),
};

export const TRANSLATED_INSTRUMENT_NAMES: Record<
  string,
  Record<InstrumentPreset, { name: string; shortName: string }>
> = {
  en: {
    [InstrumentPreset.Piano]: { name: 'Acoustic Grand Piano', shortName: 'Pno.' },
    [InstrumentPreset.Harpsichord]: { name: 'Harpsichord', shortName: 'Hch.' },
    [InstrumentPreset.Organ]: { name: 'Pipe Organ', shortName: 'Org.' },
    [InstrumentPreset.ElectricPiano]: { name: 'Electric Piano', shortName: 'E.Pno.' },
    [InstrumentPreset.Celesta]: { name: 'Celesta', shortName: 'Cel.' },
    [InstrumentPreset.Violin]: { name: 'Violin', shortName: 'Vln.' },
    [InstrumentPreset.Viola]: { name: 'Viola', shortName: 'Vla.' },
    [InstrumentPreset.Cello]: { name: 'Cello', shortName: 'Vc.' },
    [InstrumentPreset.DoubleBass]: { name: 'Double Bass', shortName: 'Db.' },
    [InstrumentPreset.Harp]: { name: 'Harp', shortName: 'Hp.' },
    [InstrumentPreset.Guitar]: { name: 'Acoustic Guitar', shortName: 'Gtr.' },
    [InstrumentPreset.ElectricGuitar]: { name: 'Electric Guitar', shortName: 'E.Gtr.' },
    [InstrumentPreset.Bass]: { name: 'Acoustic Bass', shortName: 'Cb.' },
    [InstrumentPreset.Ukulele]: { name: 'Ukulele', shortName: 'Uk.' },
    [InstrumentPreset.Banjo]: { name: 'Banjo', shortName: 'Bj.' },
    [InstrumentPreset.Mandolin]: { name: 'Mandolin', shortName: 'Mn.' },
    [InstrumentPreset.Piccolo]: { name: 'Piccolo', shortName: 'Picc.' },
    [InstrumentPreset.Flute]: { name: 'Flute', shortName: 'Fl.' },
    [InstrumentPreset.Oboe]: { name: 'Oboe', shortName: 'Ob.' },
    [InstrumentPreset.Clarinet]: { name: 'Bb Clarinet', shortName: 'Cl.' },
    [InstrumentPreset.Bassoon]: { name: 'Bassoon', shortName: 'Bsn.' },
    [InstrumentPreset.AltoSax]: { name: 'Alto Saxophone', shortName: 'A.Sax' },
    [InstrumentPreset.TenorSax]: { name: 'Tenor Saxophone', shortName: 'T.Sax' },
    [InstrumentPreset.BaritoneSax]: { name: 'Baritone Saxophone', shortName: 'B.Sax' },
    [InstrumentPreset.Recorder]: { name: 'Recorder', shortName: 'Rec.' },
    [InstrumentPreset.Trumpet]: { name: 'Bb Trumpet', shortName: 'Tpt.' },
    [InstrumentPreset.FrenchHorn]: { name: 'French Horn', shortName: 'Hn.' },
    [InstrumentPreset.Trombone]: { name: 'Trombone', shortName: 'Tbn.' },
    [InstrumentPreset.Tuba]: { name: 'Tuba', shortName: 'Tb.' },
    [InstrumentPreset.Drums]: { name: 'Drum Kit', shortName: 'Dr.' },
    [InstrumentPreset.Timpani]: { name: 'Timpani', shortName: 'Tim.' },
    [InstrumentPreset.Xylophone]: { name: 'Xylophone', shortName: 'Xyl.' },
    [InstrumentPreset.Marimba]: { name: 'Marimba', shortName: 'Mrm.' },
    [InstrumentPreset.Vibraphone]: { name: 'Vibraphone', shortName: 'Vib.' },
    [InstrumentPreset.Glockenspiel]: { name: 'Glockenspiel', shortName: 'Gl.' },
    [InstrumentPreset.SnareDrum]: { name: 'Snare Drum', shortName: 'S.D.' },
    [InstrumentPreset.BassDrum]: { name: 'Bass Drum', shortName: 'B.D.' },
    [InstrumentPreset.Cymbals]: { name: 'Cymbals', shortName: 'Cym.' },
    [InstrumentPreset.SuspendedCymbal]: { name: 'Suspended Cymbal', shortName: 'Sus. Cym.' },
    [InstrumentPreset.Triangle]: { name: 'Triangle', shortName: 'Tri.' },
    [InstrumentPreset.Tambourine]: { name: 'Tambourine', shortName: 'Tamb.' },
    [InstrumentPreset.WoodBlock]: { name: 'Wood Block', shortName: 'W.B.' },
    [InstrumentPreset.Soprano]: { name: 'Soprano', shortName: 'S.' },
    [InstrumentPreset.MezzoSoprano]: { name: 'Mezzo-Soprano', shortName: 'Mz.' },
    [InstrumentPreset.Alto]: { name: 'Alto', shortName: 'A.' },
    [InstrumentPreset.Tenor]: { name: 'Tenor', shortName: 'T.' },
    [InstrumentPreset.BaritoneVoice]: { name: 'Baritone', shortName: 'Bar.' },
    [InstrumentPreset.BassVoice]: { name: 'Bass', shortName: 'B.' },
    [InstrumentPreset.Voice]: { name: 'Solo Voice', shortName: 'Vo.' },
    [InstrumentPreset.SynthLead]: { name: 'Synth Lead', shortName: 'Ld.' },
    [InstrumentPreset.SynthPad]: { name: 'Synth Pad', shortName: 'Pd.' },
    [InstrumentPreset.BassClarinet]: { name: 'Bass Clarinet', shortName: 'B.Cl.' },
    [InstrumentPreset.Accordion]: { name: 'Accordion', shortName: 'Acc.' },
    [InstrumentPreset.Harmonica]: { name: 'Harmonica', shortName: 'Har.' },
  },
  // Catalan: follow documents/i18n/CATALAN_STYLE_GUIDE.md (register, music terms, typography, sources).
  ca: {
    [InstrumentPreset.Piano]: { name: 'Piano', shortName: 'Pn.' },
    [InstrumentPreset.Harpsichord]: { name: 'Clavicèmbal', shortName: 'Clv.' },
    [InstrumentPreset.Organ]: { name: 'Orgue', shortName: 'Org.' },
    [InstrumentPreset.ElectricPiano]: { name: 'Piano elèctric', shortName: 'Pn. el.' },
    [InstrumentPreset.Celesta]: { name: 'Celesta', shortName: 'Cel.' },
    [InstrumentPreset.Violin]: { name: 'Violí', shortName: 'Vl.' },
    [InstrumentPreset.Viola]: { name: 'Viola', shortName: 'Va.' },
    [InstrumentPreset.Cello]: { name: 'Violoncel', shortName: 'Vc.' },
    [InstrumentPreset.DoubleBass]: { name: 'Contrabaix', shortName: 'Cb.' },
    [InstrumentPreset.Harp]: { name: 'Arpa', shortName: 'Ar.' },
    [InstrumentPreset.Guitar]: { name: 'Guitarra acústica', shortName: 'Gt.' },
    [InstrumentPreset.ElectricGuitar]: { name: 'Guitarra elèctrica', shortName: 'Gt. el.' },
    [InstrumentPreset.Bass]: { name: 'Baix acústic', shortName: 'Bx.' },
    [InstrumentPreset.Ukulele]: { name: 'Ukulele', shortName: 'Uk.' },
    [InstrumentPreset.Banjo]: { name: 'Banjo', shortName: 'Bj.' },
    [InstrumentPreset.Mandolin]: { name: 'Mandolina', shortName: 'Mn.' },
    [InstrumentPreset.Piccolo]: { name: 'Flautí', shortName: 'Flt.' },
    [InstrumentPreset.Flute]: { name: 'Flauta', shortName: 'Fl.' },
    [InstrumentPreset.Oboe]: { name: 'Oboè', shortName: 'Ob.' },
    [InstrumentPreset.Clarinet]: { name: 'Clarinet', shortName: 'Cl.' },
    [InstrumentPreset.Bassoon]: { name: 'Fagot', shortName: 'Fg.' },
    [InstrumentPreset.AltoSax]: { name: 'Saxo alt', shortName: 'Sx. a.' },
    [InstrumentPreset.TenorSax]: { name: 'Saxo tenor', shortName: 'Sx. t.' },
    [InstrumentPreset.BaritoneSax]: { name: 'Saxo baríton', shortName: 'Sx. bar.' },
    [InstrumentPreset.Recorder]: { name: 'Flauta de bec', shortName: 'Fl. b.' },
    [InstrumentPreset.Trumpet]: { name: 'Trompeta', shortName: 'Tr.' },
    [InstrumentPreset.FrenchHorn]: { name: 'Trompa', shortName: 'Trp.' },
    [InstrumentPreset.Trombone]: { name: 'Trombó', shortName: 'Trb.' },
    [InstrumentPreset.Tuba]: { name: 'Tuba', shortName: 'Tb.' },
    [InstrumentPreset.Drums]: { name: 'Bateria', shortName: 'Bt.' },
    [InstrumentPreset.Timpani]: { name: 'Timbales', shortName: 'Tim.' },
    [InstrumentPreset.Xylophone]: { name: 'Xilòfon', shortName: 'Xil.' },
    [InstrumentPreset.Marimba]: { name: 'Marimba', shortName: 'Mrb.' },
    [InstrumentPreset.Vibraphone]: { name: 'Vibràfon', shortName: 'Vib.' },
    [InstrumentPreset.Glockenspiel]: { name: 'Glockenspiel', shortName: 'Gl.' },
    [InstrumentPreset.SnareDrum]: { name: 'Caixa', shortName: 'Cx.' },
    [InstrumentPreset.BassDrum]: { name: 'Bombo', shortName: 'Bb.' },
    [InstrumentPreset.Cymbals]: { name: 'Plats', shortName: 'Pl.' },
    [InstrumentPreset.SuspendedCymbal]: { name: 'Plat suspès', shortName: 'Pl. susp.' },
    [InstrumentPreset.Triangle]: { name: 'Triangle', shortName: 'Tri.' },
    [InstrumentPreset.Tambourine]: { name: 'Pandereta', shortName: 'Pand.' },
    [InstrumentPreset.WoodBlock]: { name: 'Bloc de fusta', shortName: 'Bl. f.' },
    [InstrumentPreset.Soprano]: { name: 'Soprano', shortName: 'S.' },
    [InstrumentPreset.MezzoSoprano]: { name: 'Mezzosoprano', shortName: 'Mz.' },
    [InstrumentPreset.Alto]: { name: 'Contralt', shortName: 'A.' },
    [InstrumentPreset.Tenor]: { name: 'Tenor', shortName: 'T.' },
    [InstrumentPreset.BaritoneVoice]: { name: 'Baríton', shortName: 'Br.' },
    [InstrumentPreset.BassVoice]: { name: 'Baix', shortName: 'B.' },
    [InstrumentPreset.Voice]: { name: 'Veu solista', shortName: 'V.' },
    [InstrumentPreset.SynthLead]: { name: 'Sintetitzador solista', shortName: 'Sint.' },
    [InstrumentPreset.SynthPad]: { name: 'Sintetitzador de textura', shortName: 'Sint. p.' },
    [InstrumentPreset.BassClarinet]: { name: 'Clarinet baix', shortName: 'Cl. b.' },
    [InstrumentPreset.Accordion]: { name: 'Acordió', shortName: 'Ac.' },
    [InstrumentPreset.Harmonica]: { name: 'Harmònica', shortName: 'Hm.' },
  },
  // Spanish: follow documents/i18n/SPANISH_STYLE_GUIDE.md (register, music terms, typography, sources).
  es: {
    [InstrumentPreset.Piano]: { name: 'Piano de cola', shortName: 'Pno.' },
    [InstrumentPreset.Harpsichord]: { name: 'Clavicémbalo', shortName: 'Clv.' },
    [InstrumentPreset.Organ]: { name: 'Órgano', shortName: 'Órg.' },
    [InstrumentPreset.ElectricPiano]: { name: 'Piano eléctrico', shortName: 'Pno. el.' },
    [InstrumentPreset.Celesta]: { name: 'Celesta', shortName: 'Cel.' },
    [InstrumentPreset.Violin]: { name: 'Violín', shortName: 'Vln.' },
    [InstrumentPreset.Viola]: { name: 'Viola', shortName: 'Vla.' },
    [InstrumentPreset.Cello]: { name: 'Violonchelo', shortName: 'Vc.' },
    [InstrumentPreset.DoubleBass]: { name: 'Contrabajo', shortName: 'Cb.' },
    [InstrumentPreset.Harp]: { name: 'Arpa', shortName: 'Ar.' },
    [InstrumentPreset.Guitar]: { name: 'Guitarra acústica', shortName: 'Gtr.' },
    [InstrumentPreset.ElectricGuitar]: { name: 'Guitarra eléctrica', shortName: 'G.El.' },
    [InstrumentPreset.Bass]: { name: 'Bajo acústico', shortName: 'Bx.' },
    [InstrumentPreset.Ukulele]: { name: 'Ukelele', shortName: 'Uk.' },
    [InstrumentPreset.Banjo]: { name: 'Banjo', shortName: 'Bj.' },
    [InstrumentPreset.Mandolin]: { name: 'Mandolina', shortName: 'Mn.' },
    [InstrumentPreset.Piccolo]: { name: 'Flautín', shortName: 'Fltín.' },
    [InstrumentPreset.Flute]: { name: 'Flauta', shortName: 'Fl.' },
    [InstrumentPreset.Oboe]: { name: 'Oboe', shortName: 'Ob.' },
    [InstrumentPreset.Clarinet]: { name: 'Clarinete', shortName: 'Cl.' },
    [InstrumentPreset.Bassoon]: { name: 'Fagot', shortName: 'Fg.' },
    [InstrumentPreset.AltoSax]: { name: 'Saxo alto', shortName: 'Sx. a.' },
    [InstrumentPreset.TenorSax]: { name: 'Saxo tenor', shortName: 'Sx. t.' },
    [InstrumentPreset.BaritoneSax]: { name: 'Saxo barítono', shortName: 'Sx. bar.' },
    [InstrumentPreset.Recorder]: { name: 'Flauta dulce', shortName: 'Fl. d.' },
    [InstrumentPreset.Trumpet]: { name: 'Trompeta', shortName: 'Tr.' },
    [InstrumentPreset.FrenchHorn]: { name: 'Trompa', shortName: 'Trp.' },
    [InstrumentPreset.Trombone]: { name: 'Trombón', shortName: 'Trb.' },
    [InstrumentPreset.Tuba]: { name: 'Tuba', shortName: 'Tb.' },
    [InstrumentPreset.Drums]: { name: 'Batería', shortName: 'Bt.' },
    [InstrumentPreset.Timpani]: { name: 'Timbales', shortName: 'Tim.' },
    [InstrumentPreset.Xylophone]: { name: 'Xilófono', shortName: 'Xil.' },
    [InstrumentPreset.Marimba]: { name: 'Marimba', shortName: 'Mrb.' },
    [InstrumentPreset.Vibraphone]: { name: 'Vibráfono', shortName: 'Vib.' },
    [InstrumentPreset.Glockenspiel]: { name: 'Glockenspiel', shortName: 'Gl.' },
    [InstrumentPreset.SnareDrum]: { name: 'Caja', shortName: 'Cj.' },
    [InstrumentPreset.BassDrum]: { name: 'Bombo', shortName: 'Bmb.' },
    [InstrumentPreset.Cymbals]: { name: 'Platillos', shortName: 'Plat.' },
    [InstrumentPreset.SuspendedCymbal]: { name: 'Platillo suspendido', shortName: 'Plat. susp.' },
    [InstrumentPreset.Triangle]: { name: 'Triángulo', shortName: 'Trgl.' },
    [InstrumentPreset.Tambourine]: { name: 'Pandereta', shortName: 'Pand.' },
    [InstrumentPreset.WoodBlock]: { name: 'Caja china', shortName: 'C. ch.' },
    [InstrumentPreset.Soprano]: { name: 'Soprano', shortName: 'S.' },
    [InstrumentPreset.MezzoSoprano]: { name: 'Mezzosoprano', shortName: 'Mz.' },
    [InstrumentPreset.Alto]: { name: 'Contralto', shortName: 'A.' },
    [InstrumentPreset.Tenor]: { name: 'Tenor', shortName: 'T.' },
    [InstrumentPreset.BaritoneVoice]: { name: 'Barítono', shortName: 'Br.' },
    [InstrumentPreset.BassVoice]: { name: 'Bajo', shortName: 'B.' },
    [InstrumentPreset.Voice]: { name: 'Voz solista', shortName: 'Vz.' },
    [InstrumentPreset.SynthLead]: { name: 'Sintetizador solista', shortName: 'Sint.' },
    [InstrumentPreset.SynthPad]: { name: 'Sintetizador de fondo', shortName: 'Sint. f.' },
    [InstrumentPreset.BassClarinet]: { name: 'Clarinete bajo', shortName: 'Cl. b.' },
    [InstrumentPreset.Accordion]: { name: 'Acordeón', shortName: 'Ac.' },
    [InstrumentPreset.Harmonica]: { name: 'Armónica', shortName: 'Arm.' },
  },
  // French: follow documents/i18n/FRENCH_STYLE_GUIDE.md (register, music terms, typography, sources).
  fr: {
    [InstrumentPreset.Piano]: { name: 'Piano à queue', shortName: 'Pn.' },
    [InstrumentPreset.Harpsichord]: { name: 'Clavecin', shortName: 'Clv.' },
    [InstrumentPreset.Organ]: { name: 'Orgue', shortName: 'Org.' },
    [InstrumentPreset.ElectricPiano]: { name: 'Piano électrique', shortName: 'Pn. él.' },
    [InstrumentPreset.Celesta]: { name: 'Célesta', shortName: 'Cel.' },
    [InstrumentPreset.Violin]: { name: 'Violon', shortName: 'Vl.' },
    [InstrumentPreset.Viola]: { name: 'Alto', shortName: 'Al.' },
    [InstrumentPreset.Cello]: { name: 'Violoncelle', shortName: 'Vc.' },
    [InstrumentPreset.DoubleBass]: { name: 'Contrebasse', shortName: 'Cb.' },
    [InstrumentPreset.Harp]: { name: 'Harpe', shortName: 'Hp.' },
    [InstrumentPreset.Guitar]: { name: 'Guitare acoustique', shortName: 'Guit.' },
    [InstrumentPreset.ElectricGuitar]: { name: 'Guitare électrique', shortName: 'Guit. él.' },
    [InstrumentPreset.Bass]: { name: 'Basse acoustique', shortName: 'Bs.' },
    [InstrumentPreset.Ukulele]: { name: 'Ukulélé', shortName: 'Uk.' },
    [InstrumentPreset.Banjo]: { name: 'Banjo', shortName: 'Bj.' },
    [InstrumentPreset.Mandolin]: { name: 'Mandoline', shortName: 'Mn.' },
    [InstrumentPreset.Piccolo]: { name: 'Piccolo', shortName: 'Picc.' },
    [InstrumentPreset.Flute]: { name: 'Flûte', shortName: 'Fl.' },
    [InstrumentPreset.Oboe]: { name: 'Hautbois', shortName: 'Hb.' },
    [InstrumentPreset.Clarinet]: { name: 'Clarinette', shortName: 'Cl.' },
    [InstrumentPreset.Bassoon]: { name: 'Basson', shortName: 'Bn.' },
    [InstrumentPreset.AltoSax]: { name: 'Saxophone alto', shortName: 'Sax. a.' },
    [InstrumentPreset.TenorSax]: { name: 'Saxophone ténor', shortName: 'Sax. t.' },
    [InstrumentPreset.BaritoneSax]: { name: 'Saxophone baryton', shortName: 'Sax. bar.' },
    [InstrumentPreset.Recorder]: { name: 'Flûte à bec', shortName: 'Fl. à b.' },
    [InstrumentPreset.Trumpet]: { name: 'Trompette', shortName: 'Tr.' },
    [InstrumentPreset.FrenchHorn]: { name: 'Cor', shortName: 'Cor' },
    [InstrumentPreset.Trombone]: { name: 'Trombone', shortName: 'Trb.' },
    [InstrumentPreset.Tuba]: { name: 'Tuba', shortName: 'Tb.' },
    [InstrumentPreset.Drums]: { name: 'Batterie', shortName: 'Bt.' },
    [InstrumentPreset.Timpani]: { name: 'Timbales', shortName: 'Tim.' },
    [InstrumentPreset.Xylophone]: { name: 'Xylophone', shortName: 'Xyl.' },
    [InstrumentPreset.Marimba]: { name: 'Marimba', shortName: 'Mrb.' },
    [InstrumentPreset.Vibraphone]: { name: 'Vibraphone', shortName: 'Vib.' },
    [InstrumentPreset.Glockenspiel]: { name: 'Glockenspiel', shortName: 'Gl.' },
    [InstrumentPreset.SnareDrum]: { name: 'Caisse claire', shortName: 'C. cl.' },
    [InstrumentPreset.BassDrum]: { name: 'Grosse caisse', shortName: 'G.C.' },
    [InstrumentPreset.Cymbals]: { name: 'Cymbales', shortName: 'Cymb.' },
    [InstrumentPreset.SuspendedCymbal]: { name: 'Cymbale suspendue', shortName: 'Cymb. susp.' },
    [InstrumentPreset.Triangle]: { name: 'Triangle', shortName: 'Trg.' },
    [InstrumentPreset.Tambourine]: { name: 'Tambour de basque', shortName: 'T. de b.' },
    [InstrumentPreset.WoodBlock]: { name: 'Wood-block', shortName: 'W.-b.' },
    [InstrumentPreset.Soprano]: { name: 'Soprano', shortName: 'S.' },
    [InstrumentPreset.MezzoSoprano]: { name: 'Mezzo-soprano', shortName: 'Mz.' },
    [InstrumentPreset.Alto]: { name: 'Alto', shortName: 'A.' },
    [InstrumentPreset.Tenor]: { name: 'Ténor', shortName: 'T.' },
    [InstrumentPreset.BaritoneVoice]: { name: 'Baryton', shortName: 'Br.' },
    [InstrumentPreset.BassVoice]: { name: 'Basse', shortName: 'B.' },
    [InstrumentPreset.Voice]: { name: 'Voix soliste', shortName: 'Vx.' },
    [InstrumentPreset.SynthLead]: { name: 'Synthé lead', shortName: 'Ld.' },
    [InstrumentPreset.SynthPad]: { name: 'Synthé pad', shortName: 'Pd.' },
    [InstrumentPreset.BassClarinet]: { name: 'Clarinette basse', shortName: 'Cl. b.' },
    [InstrumentPreset.Accordion]: { name: 'Accordéon', shortName: 'Acc.' },
    [InstrumentPreset.Harmonica]: { name: 'Harmonica', shortName: 'Har.' },
  },
  // German: follow documents/i18n/GERMAN_STYLE_GUIDE.md (register, music terms, typography, sources).
  de: {
    [InstrumentPreset.Piano]: { name: 'Konzertflügel', shortName: 'Klav.' },
    [InstrumentPreset.Harpsichord]: { name: 'Cembalo', shortName: 'Cem.' },
    [InstrumentPreset.Organ]: { name: 'Orgel', shortName: 'Org.' },
    [InstrumentPreset.ElectricPiano]: { name: 'E-Piano', shortName: 'E-Pn.' },
    [InstrumentPreset.Celesta]: { name: 'Celesta', shortName: 'Cel.' },
    [InstrumentPreset.Violin]: { name: 'Violine', shortName: 'Vln.' },
    [InstrumentPreset.Viola]: { name: 'Bratsche', shortName: 'Va.' },
    [InstrumentPreset.Cello]: { name: 'Cello', shortName: 'Vc.' },
    [InstrumentPreset.DoubleBass]: { name: 'Kontrabass', shortName: 'Kb.' },
    [InstrumentPreset.Harp]: { name: 'Harfe', shortName: 'Hfe.' },
    [InstrumentPreset.Guitar]: { name: 'Akustikgitarre', shortName: 'Git.' },
    [InstrumentPreset.ElectricGuitar]: { name: 'E-Gitarre', shortName: 'E-Git.' },
    [InstrumentPreset.Bass]: { name: 'Akustikbass', shortName: 'Bs.' },
    [InstrumentPreset.Ukulele]: { name: 'Ukulele', shortName: 'Uk.' },
    [InstrumentPreset.Banjo]: { name: 'Banjo', shortName: 'Bj.' },
    [InstrumentPreset.Mandolin]: { name: 'Mandoline', shortName: 'Mn.' },
    [InstrumentPreset.Piccolo]: { name: 'Piccoloflöte', shortName: 'Picc.' },
    [InstrumentPreset.Flute]: { name: 'Flöte', shortName: 'Fl.' },
    [InstrumentPreset.Oboe]: { name: 'Oboe', shortName: 'Ob.' },
    [InstrumentPreset.Clarinet]: { name: 'Klarinette', shortName: 'Kl.' },
    [InstrumentPreset.Bassoon]: { name: 'Fagott', shortName: 'Fg.' },
    [InstrumentPreset.AltoSax]: { name: 'Altsaxophon', shortName: 'A.Sax' },
    [InstrumentPreset.TenorSax]: { name: 'Tenorsaxophon', shortName: 'T.Sax' },
    [InstrumentPreset.BaritoneSax]: { name: 'Baritonsaxophon', shortName: 'B.Sax' },
    [InstrumentPreset.Recorder]: { name: 'Blockflöte', shortName: 'Bl.' },
    [InstrumentPreset.Trumpet]: { name: 'Trompete', shortName: 'Tr.' },
    [InstrumentPreset.FrenchHorn]: { name: 'Horn', shortName: 'Hr.' },
    [InstrumentPreset.Trombone]: { name: 'Posaune', shortName: 'Pos.' },
    [InstrumentPreset.Tuba]: { name: 'Tuba', shortName: 'Tb.' },
    [InstrumentPreset.Drums]: { name: 'Schlagzeug', shortName: 'Schlz.' },
    [InstrumentPreset.Timpani]: { name: 'Pauken', shortName: 'Pk.' },
    [InstrumentPreset.Xylophone]: { name: 'Xylophon', shortName: 'Xyl.' },
    [InstrumentPreset.Marimba]: { name: 'Marimba', shortName: 'Mrb.' },
    [InstrumentPreset.Vibraphone]: { name: 'Vibraphon', shortName: 'Vib.' },
    [InstrumentPreset.Glockenspiel]: { name: 'Glockenspiel', shortName: 'Gl.' },
    [InstrumentPreset.SnareDrum]: { name: 'Kleine Trommel', shortName: 'kl. Tr.' },
    [InstrumentPreset.BassDrum]: { name: 'Große Trommel', shortName: 'gr. Tr.' },
    [InstrumentPreset.Cymbals]: { name: 'Becken', shortName: 'Beck.' },
    [InstrumentPreset.SuspendedCymbal]: { name: 'Hängendes Becken', shortName: 'häng. Beck.' },
    [InstrumentPreset.Triangle]: { name: 'Triangel', shortName: 'Trgl.' },
    [InstrumentPreset.Tambourine]: { name: 'Schellentrommel', shortName: 'Schellentr.' },
    [InstrumentPreset.WoodBlock]: { name: 'Holzblock', shortName: 'Holzbl.' },
    [InstrumentPreset.Soprano]: { name: 'Sopran', shortName: 'S.' },
    [InstrumentPreset.MezzoSoprano]: { name: 'Mezzosopran', shortName: 'Mez.' },
    [InstrumentPreset.Alto]: { name: 'Alt', shortName: 'A.' },
    [InstrumentPreset.Tenor]: { name: 'Tenor', shortName: 'T.' },
    [InstrumentPreset.BaritoneVoice]: { name: 'Bariton', shortName: 'Bar.' },
    [InstrumentPreset.BassVoice]: { name: 'Bass', shortName: 'B.' },
    [InstrumentPreset.Voice]: { name: 'Solostimme', shortName: 'St.' },
    [InstrumentPreset.SynthLead]: { name: 'Synth Lead', shortName: 'Ld.' },
    [InstrumentPreset.SynthPad]: { name: 'Synth Pad', shortName: 'Pd.' },
    [InstrumentPreset.BassClarinet]: { name: 'Bassklarinette', shortName: 'B.Kl.' },
    [InstrumentPreset.Accordion]: { name: 'Akkordeon', shortName: 'Akk.' },
    [InstrumentPreset.Harmonica]: { name: 'Mundharmonika', shortName: 'Mh.' },
  },
};

export function getInstrumentByProgram(program: number): Instrument {
  const match = Object.values(PRESET_INSTRUMENTS).find((i) => i.midiProgram === program);
  return match || PRESET_INSTRUMENTS[InstrumentPreset.Piano];
}

const INSTRUMENT_NAME_MAP: Array<{ pattern: RegExp; preset: InstrumentPreset }> = [
  // Keyboards
  { pattern: /piano|klavier|pianoforte/i, preset: InstrumentPreset.Piano },
  { pattern: /harpsichord|cembalo|clavecin/i, preset: InstrumentPreset.Harpsichord },
  { pattern: /organ|orgel|orgue|órgano/i, preset: InstrumentPreset.Organ },
  { pattern: /electric.*piano|e-piano/i, preset: InstrumentPreset.ElectricPiano },
  { pattern: /celesta|celeste/i, preset: InstrumentPreset.Celesta },

  // Woodwinds (Placed before Strings to catch 'Alto Sax' before 'Alto' which is Viola)
  { pattern: /piccolo/i, preset: InstrumentPreset.Piccolo },
  { pattern: /flute|flöte|flûte|flauta/i, preset: InstrumentPreset.Flute },
  { pattern: /recorder|blockflöte|flûte.*bec|flauta.*dulce/i, preset: InstrumentPreset.Recorder },
  // The cor anglais is an oboe, whatever its name says — before the horn's `cor`/`corno`, or the
  // Nutcracker's *Cor Inglese* was bracketed with the brass.
  {
    pattern:
      /oboe|hautbois|cor\s*anglais|corno\s*inglese|cor\s*inglese|english\s*horn|englischhorn/i,
    preset: InstrumentPreset.Oboe,
  },
  {
    pattern: /bass.*clarinet|clarinet.*bass|bassklarinette/i,
    preset: InstrumentPreset.BassClarinet,
  },
  { pattern: /clarinet|klarinette|clarinette|clarinete/i, preset: InstrumentPreset.Clarinet },
  { pattern: /bassoon|fagott|basson/i, preset: InstrumentPreset.Bassoon },
  { pattern: /alto.*sax|asax/i, preset: InstrumentPreset.AltoSax },
  { pattern: /tenor.*sax|tsax/i, preset: InstrumentPreset.TenorSax },
  { pattern: /baritone.*sax|bsax/i, preset: InstrumentPreset.BaritoneSax },
  { pattern: /sax|saxophone|saxophon/i, preset: InstrumentPreset.AltoSax },

  // Strings (Bowed)
  { pattern: /violin|violine|violon\b|violín|fiddle/i, preset: InstrumentPreset.Violin },
  { pattern: /viola|bratsche/i, preset: InstrumentPreset.Viola },
  { pattern: /cello|violoncello|violoncelle/i, preset: InstrumentPreset.Cello },
  {
    pattern: /double.*bass|contrabass|kontrabass|contrebasse|contrabajo/i,
    preset: InstrumentPreset.DoubleBass,
  },

  // Strings (Plucked)
  { pattern: /harp|harfe|harpe|arpa/i, preset: InstrumentPreset.Harp },
  {
    pattern: /electric.*guitar|e-gitarre|electric guitar/i,
    preset: InstrumentPreset.ElectricGuitar,
  },
  { pattern: /bass.*guitar|e-bass|electric.*bass/i, preset: InstrumentPreset.Bass },
  { pattern: /guitar|gitarre|guitare|guitarra/i, preset: InstrumentPreset.Guitar }, // General guitar after specific
  { pattern: /ukulele|uke/i, preset: InstrumentPreset.Ukulele },
  { pattern: /banjo/i, preset: InstrumentPreset.Banjo },
  { pattern: /mandolin|mandoline|mandolino/i, preset: InstrumentPreset.Mandolin },

  // Brass
  { pattern: /french.*horn|horn|corno|cor\b|trompa/i, preset: InstrumentPreset.FrenchHorn },
  // Italian `tromba`/`trombe` is the trumpet, not the trombone — the Nutcracker's `Trombe I in
  // A` came in as a trombone, and `Trombe` as nothing at all.
  {
    pattern: /trumpet|trompete|trompette|trompeta|cornet|\btromb[ae]\b/i,
    preset: InstrumentPreset.Trumpet,
  },
  { pattern: /trombone|posaune/i, preset: InstrumentPreset.Trombone },
  // No dedicated preset for these low-brass instruments — Tuba is the closest available sound.
  {
    pattern: /tuba|euphonium|baritone.*horn|tenor.*horn|sousaphone/i,
    preset: InstrumentPreset.Tuba,
  },

  // Percussion
  { pattern: /timpani|pauken|timbales/i, preset: InstrumentPreset.Timpani },
  { pattern: /xylophone|xylophon|xilófono/i, preset: InstrumentPreset.Xylophone },
  { pattern: /marimba/i, preset: InstrumentPreset.Marimba },
  { pattern: /vibraphone|vibraphon|vibrafono/i, preset: InstrumentPreset.Vibraphone },
  { pattern: /glockenspiel|glock|campanelli/i, preset: InstrumentPreset.Glockenspiel },
  // A part named for the whole section or the kit stays a kit, even when it lists what it holds
  // — "Percussion (Snare Drum, Triangle)" is several instruments on one staff, not a snare.
  {
    pattern:
      /percussion|percusi[oó]n|schlagwerk|schlagzeug|batterie|batería|drum\s*(kit|set)|drums\b/i,
    preset: InstrumentPreset.Drums,
  },
  // Single-line instruments, before the catch-all `drum` below. Wood block before snare drum,
  // or Spanish *caja china* would read as *caja*.
  {
    pattern: /wood\s*-?\s*block|holzblock|bloc de fusta|caja china|blocco di legno/i,
    preset: InstrumentPreset.WoodBlock,
  },
  {
    pattern: /snare|caisse claire|kleine trommel|tamburo militare|cassa chiara|\bcaja\b|\bcaixa\b/i,
    preset: InstrumentPreset.SnareDrum,
  },
  {
    pattern: /bass\s*drum|gran\s*cassa|grosse caisse|gro(ß|ss)e trommel|\bbombo\b/i,
    preset: InstrumentPreset.BassDrum,
  },
  {
    pattern:
      /susp.*cymb|cymb.*susp|sus\.?\s*cym|h[äa]ngendes becken|piatto sospeso|plat(illo)?\s*susp/i,
    preset: InstrumentPreset.SuspendedCymbal,
  },
  { pattern: /cymbal|piatti|becken|platillos|\bplats\b/i, preset: InstrumentPreset.Cymbals },
  { pattern: /triang/i, preset: InstrumentPreset.Triangle },
  {
    pattern: /tambourine|tamburin|tamburello|pandereta|tambour de basque|schellentrommel/i,
    preset: InstrumentPreset.Tambourine,
  },
  { pattern: /drum|batería/i, preset: InstrumentPreset.Drums },
  // The orchestra's unpitched percussion, by the names full scores give it.
  {
    pattern: /tambur|tambour|cassa|tam-?tam|gong|castanet|claves/i,
    preset: InstrumentPreset.Drums,
  },

  // Vocals
  {
    pattern: /soprano|sopran|sopraan|\bcantus\b|\bcanto\b|\bdiscantus\b|\bsuperius\b/i,
    preset: InstrumentPreset.Soprano,
  },
  { pattern: /mezzo|mezzo.*soprano/i, preset: InstrumentPreset.MezzoSoprano },
  { pattern: /contralto|\baltus\b|\balto\b|\balt\b/i, preset: InstrumentPreset.Alto },
  {
    pattern: /tenor|\bquinto\b|\bquintus\b|\bsesto\b|\bsextus\b/i,
    preset: InstrumentPreset.Tenor,
  },
  { pattern: /baritone|bariton|baryton|bar[ií]tono/i, preset: InstrumentPreset.BaritoneVoice },
  { pattern: /\bbass\b|\bbas\b|\bbasso\b|\bbassus\b/i, preset: InstrumentPreset.BassVoice },
  { pattern: /voice|vocals|stimme|voix|voz|choir|chorus/i, preset: InstrumentPreset.Voice },

  // Others
  { pattern: /accordion|akkordeon|accordéon|acordeón/i, preset: InstrumentPreset.Accordion },
  { pattern: /harmonica|mundharmonika|armónica/i, preset: InstrumentPreset.Harmonica },
  { pattern: /synth.*lead/i, preset: InstrumentPreset.SynthLead },
  { pattern: /synth.*pad/i, preset: InstrumentPreset.SynthPad },
];

/**
 * Playable written MIDI pitch range for an instrument preset:
 * - `comfortableMin`..`comfortableMax`: standard playable register (normal ink).
 * - `absoluteMin`..`comfortableMin - 1` and `comfortableMax + 1`..`absoluteMax`: extreme professional register (amber warning).
 * - `< absoluteMin` or `> absoluteMax`: physically unplayable on the instrument (red warning).
 */
export interface InstrumentPlayableRange {
  comfortableMin: number;
  comfortableMax: number;
  absoluteMin: number;
  absoluteMax: number;
}

export const INSTRUMENT_PLAYABLE_RANGES: Partial<
  Record<InstrumentPreset, InstrumentPlayableRange>
> = {
  // Keyboards
  [InstrumentPreset.Piano]: {
    absoluteMin: 21,
    comfortableMin: 24,
    comfortableMax: 103,
    absoluteMax: 108,
  },
  [InstrumentPreset.Harpsichord]: {
    absoluteMin: 29,
    comfortableMin: 33,
    comfortableMax: 86,
    absoluteMax: 89,
  },
  [InstrumentPreset.Organ]: {
    absoluteMin: 36,
    comfortableMin: 36,
    comfortableMax: 91,
    absoluteMax: 96,
  },
  [InstrumentPreset.ElectricPiano]: {
    absoluteMin: 28,
    comfortableMin: 33,
    comfortableMax: 98,
    absoluteMax: 103,
  },
  [InstrumentPreset.Celesta]: {
    absoluteMin: 48,
    comfortableMin: 48,
    comfortableMax: 93,
    absoluteMax: 96,
  },
  // Strings
  [InstrumentPreset.Violin]: {
    absoluteMin: 55,
    comfortableMin: 55,
    comfortableMax: 93,
    absoluteMax: 105,
  },
  [InstrumentPreset.Viola]: {
    absoluteMin: 48,
    comfortableMin: 48,
    comfortableMax: 81,
    absoluteMax: 88,
  },
  [InstrumentPreset.Cello]: {
    absoluteMin: 36,
    comfortableMin: 36,
    comfortableMax: 72,
    absoluteMax: 81,
  },
  [InstrumentPreset.DoubleBass]: {
    absoluteMin: 40,
    comfortableMin: 40,
    comfortableMax: 72,
    absoluteMax: 79,
  },
  [InstrumentPreset.Harp]: {
    absoluteMin: 23,
    comfortableMin: 28,
    comfortableMax: 98,
    absoluteMax: 104,
  },
  [InstrumentPreset.Guitar]: {
    absoluteMin: 40,
    comfortableMin: 40,
    comfortableMax: 84,
    absoluteMax: 88,
  },
  [InstrumentPreset.ElectricGuitar]: {
    absoluteMin: 40,
    comfortableMin: 40,
    comfortableMax: 86,
    absoluteMax: 91,
  },
  [InstrumentPreset.Bass]: {
    absoluteMin: 28,
    comfortableMin: 28,
    comfortableMax: 60,
    absoluteMax: 67,
  },
  [InstrumentPreset.Ukulele]: {
    absoluteMin: 60,
    comfortableMin: 60,
    comfortableMax: 76,
    absoluteMax: 81,
  },
  [InstrumentPreset.Banjo]: {
    absoluteMin: 48,
    comfortableMin: 48,
    comfortableMax: 71,
    absoluteMax: 74,
  },
  [InstrumentPreset.Mandolin]: {
    absoluteMin: 55,
    comfortableMin: 55,
    comfortableMax: 81,
    absoluteMax: 88,
  },
  // Woodwinds
  [InstrumentPreset.Recorder]: {
    absoluteMin: 72,
    comfortableMin: 72,
    comfortableMax: 93,
    absoluteMax: 98,
  },
  [InstrumentPreset.Piccolo]: {
    absoluteMin: 62,
    comfortableMin: 64,
    comfortableMax: 91,
    absoluteMax: 96,
  },
  [InstrumentPreset.Flute]: {
    absoluteMin: 59,
    comfortableMin: 60,
    comfortableMax: 93,
    absoluteMax: 98,
  },
  [InstrumentPreset.Oboe]: {
    absoluteMin: 58,
    comfortableMin: 59,
    comfortableMax: 88,
    absoluteMax: 93,
  },
  [InstrumentPreset.Clarinet]: {
    absoluteMin: 52,
    comfortableMin: 52,
    comfortableMax: 88,
    absoluteMax: 96,
  },
  [InstrumentPreset.BassClarinet]: {
    absoluteMin: 48,
    comfortableMin: 50,
    comfortableMax: 84,
    absoluteMax: 91,
  },
  [InstrumentPreset.Bassoon]: {
    absoluteMin: 34,
    comfortableMin: 34,
    comfortableMax: 69,
    absoluteMax: 75,
  },
  [InstrumentPreset.AltoSax]: {
    absoluteMin: 58,
    comfortableMin: 58,
    comfortableMax: 85,
    absoluteMax: 90,
  },
  [InstrumentPreset.TenorSax]: {
    absoluteMin: 58,
    comfortableMin: 58,
    comfortableMax: 85,
    absoluteMax: 90,
  },
  [InstrumentPreset.BaritoneSax]: {
    absoluteMin: 57,
    comfortableMin: 58,
    comfortableMax: 84,
    absoluteMax: 89,
  },
  // Brass
  [InstrumentPreset.Trumpet]: {
    absoluteMin: 54,
    comfortableMin: 55,
    comfortableMax: 81,
    absoluteMax: 86,
  },
  [InstrumentPreset.FrenchHorn]: {
    absoluteMin: 35,
    comfortableMin: 41,
    comfortableMax: 74,
    absoluteMax: 77,
  },
  [InstrumentPreset.Trombone]: {
    absoluteMin: 40,
    comfortableMin: 41,
    comfortableMax: 70,
    absoluteMax: 77,
  },
  [InstrumentPreset.Tuba]: {
    absoluteMin: 26,
    comfortableMin: 29,
    comfortableMax: 58,
    absoluteMax: 65,
  },
  // Pitched Percussion
  [InstrumentPreset.Timpani]: {
    absoluteMin: 38,
    comfortableMin: 40,
    comfortableMax: 57,
    absoluteMax: 60,
  },
  [InstrumentPreset.Xylophone]: {
    absoluteMin: 65,
    comfortableMin: 65,
    comfortableMax: 103,
    absoluteMax: 108,
  },
  [InstrumentPreset.Marimba]: {
    absoluteMin: 45,
    comfortableMin: 48,
    comfortableMax: 91,
    absoluteMax: 96,
  },
  [InstrumentPreset.Vibraphone]: {
    absoluteMin: 53,
    comfortableMin: 53,
    comfortableMax: 86,
    absoluteMax: 89,
  },
  [InstrumentPreset.Glockenspiel]: {
    absoluteMin: 55,
    comfortableMin: 55,
    comfortableMax: 81,
    absoluteMax: 84,
  },
  // Vocals
  [InstrumentPreset.Soprano]: {
    absoluteMin: 59,
    comfortableMin: 60,
    comfortableMax: 81,
    absoluteMax: 84,
  },
  [InstrumentPreset.MezzoSoprano]: {
    absoluteMin: 55,
    comfortableMin: 57,
    comfortableMax: 77,
    absoluteMax: 81,
  },
  [InstrumentPreset.Alto]: {
    absoluteMin: 52,
    comfortableMin: 55,
    comfortableMax: 74,
    absoluteMax: 77,
  },
  [InstrumentPreset.Tenor]: {
    absoluteMin: 47,
    comfortableMin: 48,
    comfortableMax: 69,
    absoluteMax: 72,
  },
  [InstrumentPreset.BaritoneVoice]: {
    absoluteMin: 41,
    comfortableMin: 43,
    comfortableMax: 64,
    absoluteMax: 67,
  },
  [InstrumentPreset.BassVoice]: {
    absoluteMin: 36,
    comfortableMin: 40,
    comfortableMax: 60,
    absoluteMax: 64,
  },
  [InstrumentPreset.Voice]: {
    absoluteMin: 36,
    comfortableMin: 43,
    comfortableMax: 79,
    absoluteMax: 84,
  },
  // Others
  [InstrumentPreset.Accordion]: {
    absoluteMin: 53,
    comfortableMin: 53,
    comfortableMax: 88,
    absoluteMax: 93,
  },
  [InstrumentPreset.Harmonica]: {
    absoluteMin: 60,
    comfortableMin: 60,
    comfortableMax: 91,
    absoluteMax: 96,
  },
};

export function getInstrumentPlayableRange(
  soundOrKey: string,
): InstrumentPlayableRange | undefined {
  return INSTRUMENT_PLAYABLE_RANGES[soundOrKey as InstrumentPreset];
}

/**
 * Guesses the instrument based on a string (like part name).
 * Uses a robust pattern matching system to support multiple languages and common abbreviations.
 */
export function guessInstrumentByName(name: string): Instrument {
  if (!name) return PRESET_INSTRUMENTS[InstrumentPreset.Piano];

  for (const mapping of INSTRUMENT_NAME_MAP) {
    if (mapping.pattern.test(name)) {
      const inst = PRESET_INSTRUMENTS[mapping.preset];
      if (inst) return inst;
    }
  }

  return PRESET_INSTRUMENTS[InstrumentPreset.Piano];
}
