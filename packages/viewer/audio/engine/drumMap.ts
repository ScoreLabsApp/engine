import { Note } from '../../models/Note';
import { PercussionMapEntry, resolveUnpitched } from '../../models/types';
import { DrumVoice, GM_PERCUSSION } from './drumVoices';

export { DrumVoice, GM_PERCUSSION, VOICE_TO_GM } from './drumVoices';

/**
 * Which drum a written note means.
 *
 * The staff-position map and the "does this note name its own drum?" question
 * both live in core, because MusicXML export and MIDI export need exactly the
 * same answer. All that is left here is turning the General MIDI number that
 * comes back into the voice this kit knows how to synthesise.
 */
export function resolveDrumVoice(note: Note, map?: PercussionMapEntry[]): DrumVoice {
  return GM_PERCUSSION[resolveUnpitched(note, map)] ?? DrumVoice.Snare;
}

/**
 * Drums that silence each other.
 *
 * A hi-hat cannot be open and closed at once, and a cymbal grabbed by the hand
 * stops ringing — so these share a group, and a new hit in a group cuts the one
 * before it instead of layering on top.
 */
export const CHOKE_GROUPS: DrumVoice[][] = [
  [DrumVoice.HihatClosed, DrumVoice.HihatOpen, DrumVoice.HihatPedal],
  [DrumVoice.CuicaMuted, DrumVoice.CuicaOpen],
  [DrumVoice.TriangleMuted, DrumVoice.TriangleOpen],
  [DrumVoice.CongaMuted, DrumVoice.CongaOpen],
  [DrumVoice.GuiroShort, DrumVoice.GuiroLong],
  [DrumVoice.WhistleShort, DrumVoice.WhistleLong],
];

const CHOKE_GROUP_OF = new Map<DrumVoice, number>();
CHOKE_GROUPS.forEach((group, index) => group.forEach((v) => CHOKE_GROUP_OF.set(v, index)));

export function chokeGroupOf(voice: DrumVoice): number | undefined {
  return CHOKE_GROUP_OF.get(voice);
}
