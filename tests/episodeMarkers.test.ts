import { describe, it, expect } from 'vitest';
import { parseEpisodeMarker } from '../src/core/episodeMarkers';

describe('parseEpisodeMarker', () => {
  it('should parse "1 сезон, 2 серия"', () => {
    const result = parseEpisodeMarker('1 сезон, 2 серия', undefined, true);
    expect(result).toEqual({
      season: '1',
      episode: '2',
      watched: true
    });
  });

  it('should parse "2 сезон 3 серія"', () => {
    const result = parseEpisodeMarker('2 сезон 3 серія', undefined, false);
    expect(result).toEqual({
      season: '2',
      episode: '3',
      watched: false
    });
  });

  it('should parse "Season 1 Episode 4"', () => {
    const result = parseEpisodeMarker('Season 1 Episode 4', 'schedule1', true);
    expect(result).toEqual({
      season: '1',
      episode: '4',
      scheduleId: 'schedule1',
      watched: true
    });
  });

  it('should parse "S02E05"', () => {
    const result = parseEpisodeMarker('S02E05', undefined, true);
    expect(result).toEqual({
      season: '2',
      episode: '5',
      watched: true
    });
  });

  it('should parse "1 season 2 episode"', () => {
    const result = parseEpisodeMarker('1 season 2 episode', 'schedule2', false);
    expect(result).toEqual({
      season: '1',
      episode: '2',
      scheduleId: 'schedule2',
      watched: false
    });
  });

  it('should return undefined for ambiguous input', () => {
    const result = parseEpisodeMarker('Season 1 Episode 4 Season 2', undefined, true);
    expect(result).toBeUndefined();
  });

  it('should return undefined when watched is undefined', () => {
    const result = parseEpisodeMarker('Season 1 Episode 4', undefined, undefined);
    expect(result).toBeUndefined();
  });

  it('should return undefined for unrecognized format', () => {
    const result = parseEpisodeMarker('Unknown format', undefined, true);
    expect(result).toBeUndefined();
  });
});
