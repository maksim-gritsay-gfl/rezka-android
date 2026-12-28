export interface EpisodeMarker {
  season: string;
  episode: string;
  scheduleId?: string;
  watched: boolean;
}


export interface EpisodeNumbers { season: string; episode: string }

export function episodeNumbers(label: string): EpisodeNumbers | undefined {
  const text = label.replace(/\s*\([^()]*\)\s*$/, '').trim();
  const match = text.match(/^(\d+)\s*(?:сезон|season)[\s,.:–-]*(\d+)\s*(?:серия|серія|episode)$/i)
    ?? text.match(/^season\s*(\d+)[\s,.:–-]*episode\s*(\d+)$/i)
    ?? text.match(/^s(\d+)\s*e(\d+)$/i);
  if (!match) return;
  return {season:String(Number(match[1])),episode:String(Number(match[2]))};
}

export function parseEpisodeMarker(label: string, scheduleId: string | undefined, watched: boolean | undefined): EpisodeMarker | undefined {
  const numbers = episodeNumbers(label);
  if (!numbers || watched === undefined) return;
  return {...numbers, scheduleId, watched};
}

export function markerKey(season: string, episode: string) {
  return season.replace(/^0+(?=\d)/,'') + ':' + episode.replace(/^0+(?=\d)/,'');
}
