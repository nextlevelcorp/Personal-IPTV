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
}
