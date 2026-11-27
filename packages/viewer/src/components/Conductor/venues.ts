/**
 * The halls Maestro mode can play in. Each is a stylised 3D take on a real venue, built in code
 * (see `stage3d/venues/`), not a photo or a scanned model. The choice is saved with the score, in
 * its `stage` block.
 *
 * This list is the one place that says which halls exist and who may use them; it has no three.js
 * in it, so the picker can show it without loading the 3D stage.
 */

export type VenueId =
  | 'concert-hall'
  | 'palau'
  | 'liceu'
  | 'scala'
  | 'musikverein'
  | 'concertgebouw'
  | 'royal-albert-hall'
  | 'carnegie-hall'
  | 'philharmonie-berlin'
  | 'elbphilharmonie'
  | 'disney-hall'
  | 'sydney-opera-house';

/** Who may play in a hall: everyone, or Premium (and School) accounts only. */
export type VenueAccess = 'free' | 'premium';

export interface VenueInfo {
  id: VenueId;
  access: VenueAccess;
  /** Colours for the picker's swatch and the flat 2D stage: the walls, then the accent. */
  colors: [string, string];
}

export const DEFAULT_VENUE: VenueId = 'concert-hall';

export const VENUES: readonly VenueInfo[] = [
  { id: 'concert-hall', access: 'free', colors: ['#3a2416', '#7c7c86'] },
  { id: 'palau', access: 'free', colors: ['#c98a3a', '#3f8f7a'] },
  { id: 'liceu', access: 'free', colors: ['#7d121b', '#c9a14a'] },
  { id: 'scala', access: 'free', colors: ['#efe6d0', '#9a1b24'] },
  { id: 'musikverein', access: 'free', colors: ['#c9a14a', '#7a1e22'] },
  { id: 'concertgebouw', access: 'free', colors: ['#e9e2cf', '#8a1f2a'] },
  { id: 'royal-albert-hall', access: 'free', colors: ['#8a1f2a', '#c9a14a'] },
  { id: 'carnegie-hall', access: 'free', colors: ['#f1ebdf', '#9a1d2a'] },
  { id: 'philharmonie-berlin', access: 'free', colors: ['#e8c25a', '#c9a074'] },
  { id: 'elbphilharmonie', access: 'free', colors: ['#ecebe6', '#2a3446'] },
  { id: 'disney-hall', access: 'free', colors: ['#c88b55', '#d9534f'] },
  { id: 'sydney-opera-house', access: 'free', colors: ['#efe9dc', '#a5553a'] },
];

export function venueInfo(id: VenueId): VenueInfo {
  return VENUES.find((v) => v.id === id) ?? VENUES[0];
}

/** The hall a score's `stage.venue` names; an unknown or missing id is the default hall. */
export function venueFromStage(venue: string | undefined): VenueId {
  return VENUES.find((v) => v.id === venue)?.id ?? DEFAULT_VENUE;
}

export function canUseVenue(venue: VenueInfo, hasPremium: boolean): boolean {
  return venue.access === 'free' || hasPremium;
}

/**
 * The hall to actually show: a score saved in a Premium hall plays in the default one for
 * someone without Premium, rather than not opening.
 */
export function playableVenue(id: VenueId, hasPremium: boolean): VenueId {
  return canUseVenue(venueInfo(id), hasPremium) ? id : DEFAULT_VENUE;
}
