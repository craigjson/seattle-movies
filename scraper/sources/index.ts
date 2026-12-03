import type { Source } from '../lib/source.ts';
import { beacon } from './beacon.ts';
import { cinemaclockSources } from './cinemaclock.ts';
import { grandIllusion } from './grand-illusion.ts';
import { crest } from './landmark.ts';
import { nwff } from './nwff.ts';
import { pacsci } from './pacsci.ts';
import { siff } from './siff.ts';
import { tasveer } from './tasveer.ts';
import { majesticBay } from './veezi.ts';

export const SOURCES: Source[] = [
  siff, nwff, beacon, grandIllusion, tasveer, majesticBay, crest, pacsci,
  ...cinemaclockSources,
];
