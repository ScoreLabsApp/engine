import { describe, expect, it } from 'vitest';

import {
  DEFAULT_VENUE,
  VENUES,
  VenueInfo,
  canUseVenue,
  playableVenue,
  venueFromStage,
} from '../../src/components/Conductor/venues';

describe('venues', () => {
  it('reads the hall a score was saved in, and the default for anything else', () => {
    expect(venueFromStage('palau')).toBe('palau');
    expect(venueFromStage(undefined)).toBe(DEFAULT_VENUE);
    expect(venueFromStage('a-hall-from-a-newer-version')).toBe(DEFAULT_VENUE);
  });

  it('keeps every hall free for now', () => {
    for (const v of VENUES) expect(canUseVenue(v, false)).toBe(true);
    expect(playableVenue('palau', false)).toBe('palau');
  });

  it('opens a Premium hall only to Premium accounts', () => {
    const premiumHall: VenueInfo = { id: 'palau', access: 'premium', colors: ['#000', '#fff'] };

    expect(canUseVenue(premiumHall, false)).toBe(false);
    expect(canUseVenue(premiumHall, true)).toBe(true);
  });
});
