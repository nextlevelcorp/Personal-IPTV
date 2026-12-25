export interface Category {
  id: string;
  name: string;
}

export interface Channel {
  id: string;
  /** Channel number shown to the user (provider order). */
  num: number;
  name: string;
  logo?: string;
  categoryId: string;
  url: string;
  /** Xtream stream id, used for EPG. */
  streamId?: number;
  epgId?: string;
  /** Days of catch-up archive the provider keeps for this channel (0 = none). */
  archiveDays?: number;
}

export interface AccountInfo {
  username?: string;
  status?: string;
  expiresAt?: Date | null;
  maxConnections?: number;
  activeConnections?: number;
}

export interface LiveLibrary {
  categories: Category[];
  channels: Channel[];
  info: AccountInfo;
}

export interface EpgEntry {
  title: string;
  start: Date;
  end: Date;
  description?: string;
  /** Provider says a recording exists (catch-up). */
  hasArchive?: boolean;
  /** Start time as the provider wrote it, in the server's time zone ("YYYY-MM-DD HH:MM:SS"). */
  startRaw?: string;
}

export interface VodItem {
  id: string;
  streamId: number;
  name: string;
  poster?: string;
  categoryId: string;
  rating?: number;
  year?: string;
  ext: string;
  added?: number;
}

export interface SeriesItem {
  id: string;
  seriesId: number;
  name: string;
  poster?: string;
  categoryId: string;
  rating?: number;
  year?: string;
  plot?: string;
}

export interface Episode {
  id: string;
  episodeId: string;
  season: number;
  num: number;
  title: string;
  ext: string;
  plot?: string;
  still?: string;
  durationSec?: number;
}

export interface SeriesDetail {
  plot?: string;
  genre?: string;
  cast?: string;
  backdrop?: string;
  seasons: { season: number; name: string; episodes: Episode[] }[];
}

export interface MovieDetail {
  plot?: string;
  genre?: string;
  cast?: string;
  director?: string;
  durationSec?: number;
  backdrop?: string;
  year?: string;
}

/** Something the player can play. Live channels have no duration. */
export interface Playable {
  key: string; // stable id for resume, e.g. "movie:123", "ep:456", "live:x789"
  kind: 'live' | 'movie' | 'episode' | 'catchup';
  title: string;
  subtitle?: string;
  url: string;
  poster?: string;
  /** For episodes: the series it belongs to, so "continue watching" can reopen it. */
  seriesId?: number;
  /** For episodes: nothing follows this one, so finishing it finishes the series. */
  last?: boolean;
  /** Enough to rebuild the URL later, so saved history never needs the URL (it holds credentials). */
  ref?: { streamId?: number; episodeId?: string; ext: string };
}

export interface Catalog<T> {
  categories: Category[];
  items: T[];
}
