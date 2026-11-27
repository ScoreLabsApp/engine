import type { VenueId } from '../../venues';
import { buildCarnegieHall } from './carnegieHall';
import { buildConcertHall } from './concertHall';
import { buildConcertgebouw } from './concertgebouw';
import { buildDisneyHall } from './disneyHall';
import { buildElbphilharmonie } from './elbphilharmonie';
import { buildLiceu } from './liceu';
import { buildMusikverein } from './musikverein';
import { buildPalau } from './palau';
import { buildPhilharmonieBerlin } from './philharmonieBerlin';
import { buildRoyalAlbertHall } from './royalAlbertHall';
import { buildScala } from './scala';
import { buildSydney } from './sydney';
import type { VenueBuild, VenueContext } from './types';

export type { VenueBuild, VenueContext };

const BUILDERS: Record<VenueId, (ctx: VenueContext) => VenueBuild> = {
  'concert-hall': buildConcertHall,
  palau: buildPalau,
  liceu: buildLiceu,
  scala: buildScala,
  musikverein: buildMusikverein,
  concertgebouw: buildConcertgebouw,
  'royal-albert-hall': buildRoyalAlbertHall,
  'carnegie-hall': buildCarnegieHall,
  'philharmonie-berlin': buildPhilharmonieBerlin,
  elbphilharmonie: buildElbphilharmonie,
  'disney-hall': buildDisneyHall,
  'sydney-opera-house': buildSydney,
};

export function buildVenue(id: VenueId, ctx: VenueContext): VenueBuild {
  return BUILDERS[id](ctx);
}
