export enum Articulation {
  Staccato = 'staccato',
  Accent = 'accent',
  Tenuto = 'tenuto',
  Marcato = 'marcato',
  Fermata = 'fermata',
  Staccatissimo = 'staccatissimo',
  Caesura = 'caesura',
  BreathMark = 'breath-mark',
  Legato = 'legato',
  Portato = 'portato',
  // Jazz pitch inflections. Doit and Fall bend away from the note after it is
  // sounded; Scoop and Plop bend into it beforehand.
  Doit = 'doit',
  Fall = 'fall',
  Scoop = 'scoop',
  Plop = 'plop',
  /** Off-the-string bowing. Distinct from staccatissimo, which is a wedge. */
  Spiccato = 'spiccato',
  /** Horn hand-stopping, and damped percussion: `+`. */
  Stopped = 'stopped',
  /** The release of a stopped note: `o`. */
  Open = 'open',
  /** Bartók pizzicato — the string is pulled and snaps back on the fingerboard. */
  SnapPizzicato = 'snap-pizzicato',
  /**
   * The analytical marks: how a note is *weighted*, rather than how it is attacked.
   *
   * A soft accent swells and falls within the note rather than striking it, so it is drawn as
   * a closed hairpin. Stress and unstress mark a beat as strong or weak against the metre,
   * and belong to early music and to analysis rather than to performance directions.
   */
  SoftAccent = 'soft-accent',
  Stress = 'stress',
  Unstress = 'unstress',
  /** Pipe organ pedal toe mark (`^`, *Behind Bars* p. 346). */
  OrganToe = 'organ-toe',
  /** Pipe organ pedal heel mark (`o`, *Behind Bars* p. 346). */
  OrganHeel = 'organ-heel',
  /** Cello / double-bass thumb position (`\uE624`, *Behind Bars* p. 412). */
  ThumbPosition = 'thumb-position',
  /** Bow on bridge (*sul ponticello* glyph `\uE620`, *Behind Bars* p. 409). */
  SulPonticello = 'sul-ponticello',
  /** Bow over fingerboard (*sul tasto* glyph `\uE621`, *Behind Bars* p. 409). */
  SulTasto = 'sul-tasto',
  /** Cymbal choke / damped percussion (`⊕`, `\uE635`, *Behind Bars* pp. 266–295). */
  Choke = 'choke',
  /** Soft yarn mallet pictogram (`\uE770`, *Behind Bars* p. 291). */
  BeaterSoftYarn = 'beater-soft-yarn',
  /** Hard yarn mallet pictogram (`\uE778`, *Behind Bars* p. 291). */
  BeaterHardYarn = 'beater-hard-yarn',
  /** Wood xylophone mallet pictogram (`\uE790`, *Behind Bars* p. 291). */
  BeaterWood = 'beater-wood',
  /** Metal hammer / chime beater pictogram (`\uE79C`, *Behind Bars* p. 291). */
  BeaterMetal = 'beater-metal',
  /** Wire brushes pictogram (`\uE7A0`, *Behind Bars* p. 291). */
  BeaterWireBrush = 'beater-wire-brush',
  /** Soft timpani mallet pictogram (`\uE788`, *Behind Bars* p. 291). */
  BeaterSoftTimpani = 'beater-soft-timpani',
  /** Hand / fist percussion pictogram (`\uE7E3`, *Behind Bars* p. 291). */
  BeaterHand = 'beater-hand',
  /** Suspended cymbal instrument pictogram (`\uE712`, *Behind Bars* p. 288). */
  PictSuspendedCymbal = 'pict-suspended-cymbal',
  /** Tam-tam / gong instrument pictogram (`\uE710`, *Behind Bars* p. 288). */
  PictTamTam = 'pict-tam-tam',
  /** Triangle instrument pictogram (`\uE726`, *Behind Bars* p. 288). */
  PictTriangle = 'pict-triangle',
  /** Wood block instrument pictogram (`\uE6F0`, *Behind Bars* p. 288). */
  PictWoodBlock = 'pict-wood-block',
  /** Harp damping / *sons étouffés* (`⊕`, `\uE680`, *Behind Bars* pp. 351–354). */
  HarpDamped = 'harp-damped',
  /** Brass half-stopped (`⊕`, `\uE5E6`, *Behind Bars* p. 388). */
  HalfStopped = 'half-stopped',
  /** Brass straight mute (`\uE5E8`, *Behind Bars* pp. 390–394). */
  MuteStraight = 'mute-straight',
  /** Brass cup mute (`\uE5E9`, *Behind Bars* pp. 390–394). */
  MuteCup = 'mute-cup',
  /** Brass Harmon / wah-wah mute (`\uE5EA`, *Behind Bars* pp. 390–394). */
  MuteHarmon = 'mute-harmon',
  /** Vocal *Sprechstimme* crossed stem (`×` on stem, *Behind Bars* p. 453). */
  Sprechstimme = 'sprechstimme',
}
