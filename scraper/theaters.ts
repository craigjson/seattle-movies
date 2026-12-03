import type { Theater } from '../shared/types.ts';

export const THEATERS: Theater[] = [
  { id: 'siff-uptown', name: 'SIFF Cinema Uptown', hood: 'Lower Queen Anne', kind: 'rep', url: 'https://www.siff.net/cinema/cinema-venues/siff-cinema-uptown' },
  { id: 'siff-downtown', name: 'SIFF Cinema Downtown', hood: 'Belltown', kind: 'rep', url: 'https://www.siff.net/cinema/cinema-venues/siff-cinema-downtown' },
  { id: 'siff-film-center', name: 'SIFF Film Center', hood: 'Seattle Center', kind: 'rep', url: 'https://www.siff.net/cinema/cinema-venues/siff-film-center' },
  { id: 'nwff', name: 'Northwest Film Forum', hood: 'Capitol Hill', kind: 'rep', url: 'https://nwfilmforum.org/calendar/' },
  { id: 'beacon', name: 'The Beacon', hood: 'Columbia City', kind: 'rep', url: 'https://thebeacon.film/calendar' },
  { id: 'tasveer', name: 'Tasveer Film Center', hood: 'Columbia City', kind: 'rep', url: 'https://filmcenter.tasveer.org/home' },
  { id: 'grand-illusion', name: 'Grand Illusion pop-up', hood: 'Partner venues', kind: 'rep', url: 'https://grandillusioncinema.org/calendar/' },
  { id: 'majestic-bay', name: 'Majestic Bay', hood: 'Ballard', kind: 'hood', url: 'https://ticketing.useast.veezi.com/sessions/qnxpcc571jey8whdwrczs2c7g8' },
  { id: 'admiral', name: 'Admiral Theater', hood: 'West Seattle', kind: 'hood', url: 'https://www.farawayentertainment.com/movie-theatres/washington/seattle/admiral-theater' },
  { id: 'crest', name: 'Crest Cinema Center', hood: 'Shoreline', kind: 'hood', url: 'https://www.landmarktheatres.com/our-locations/x00mt-landmark-crest-cinema-center-shoreline/' },
  { id: 'amc-pacific-place', name: 'AMC Pacific Place 11', hood: 'Downtown', kind: 'plex', url: 'https://www.amctheatres.com/movie-theatres/seattle-tacoma/amc-pacific-place-11/showtimes' },
  { id: 'amc-oak-tree', name: 'AMC Oak Tree 6', hood: 'North Seattle', kind: 'plex', url: 'https://www.amctheatres.com/movie-theatres/seattle-tacoma/amc-oak-tree-6/showtimes' },
  { id: 'regal-meridian', name: 'Regal Meridian', hood: 'Downtown', kind: 'plex', url: 'https://www.regmovies.com/theatres/regal-meridian-4dx-1931' },
  { id: 'regal-thornton', name: 'Regal Thornton Place', hood: 'Northgate', kind: 'plex', url: 'https://www.regmovies.com/theatres/regal-thornton-place-imax-1937' },
  { id: 'pacsci-imax', name: 'Pacific Science Center IMAX', hood: 'Seattle Center', kind: 'plex', url: 'https://my.pacificsciencecenter.org/events?k=imax' },
];

export const THEATER_BY_ID = new Map(THEATERS.map((t) => [t.id, t]));

export function theater(id: string): Theater {
  const t = THEATER_BY_ID.get(id);
  if (!t) throw new Error(`Unknown theater id: ${id}`);
  return t;
}
