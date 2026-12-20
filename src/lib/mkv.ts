// Reads the track list from the start of a Matroska (MKV/WebM) file: the TV's media server
// tells how many subtitle tracks a film has but not their language, the file header does.

export interface MkvTrack {
  type: 'video' | 'audio' | 'subtitle' | 'other';
  language: string;
  name: string;
  forced: boolean;
}

const ID_EBML = 0x1a45dfa3;
const ID_SEGMENT = 0x18538067;
const ID_TRACKS = 0x1654ae6b;
const ID_TRACK_ENTRY = 0xae;
const ID_TRACK_TYPE = 0x83;
const ID_LANGUAGE = 0x22b59c;
const ID_LANGUAGE_IETF = 0x22b59d;
const ID_NAME = 0x536e;
const ID_FLAG_FORCED = 0x55aa;
const ID_CLUSTER = 0x1f43b675;

/** Element ID with its length marker bits kept (as Matroska IDs are written). */
function readId(b: Uint8Array, p: number): [number, number] | null {
  const first = b[p];
  if (first === undefined) return null;
  let len = 1;
  while (len <= 4 && !(first & (0x80 >> (len - 1)))) len++;
  if (len > 4 || p + len > b.length) return null;
  let v = 0;
  for (let i = 0; i < len; i++) v = v * 256 + b[p + i];
  return [v, len];
}

/** Data size; -1 for "unknown size" (all value bits set). */
function readSize(b: Uint8Array, p: number): [number, number] | null {
  const first = b[p];
  if (first === undefined) return null;
  let len = 1;
  while (len <= 8 && !(first & (0x80 >> (len - 1)))) len++;
  if (len > 8 || p + len > b.length) return null;
  let v = first & (0xff >> len);
  let allOnes = v === 0xff >> len;
  for (let i = 1; i < len; i++) {
    v = v * 256 + b[p + i];
    if (b[p + i] !== 0xff) allOnes = false;
  }
  return [allOnes ? -1 : v, len];
}

function text(b: Uint8Array, from: number, to: number): string {
  let s = '';
  for (let i = from; i < to && b[i] !== 0; i++) s += String.fromCharCode(b[i]);
  try {
    return decodeURIComponent(escape(s)); // UTF-8 bytes to text
  } catch {
    return s;
  }
}

function uint(b: Uint8Array, from: number, to: number): number {
  let v = 0;
  for (let i = from; i < to; i++) v = v * 256 + b[i];
  return v;
}

function parseEntry(b: Uint8Array, from: number, to: number): MkvTrack {
  const t: MkvTrack = { type: 'other', language: '', name: '', forced: false };
  let ietf = '';
  let p = from;
  while (p < to) {
    const id = readId(b, p);
    if (!id) break;
    const size = readSize(b, p + id[1]);
    if (!size || size[0] < 0) break;
    const start = p + id[1] + size[1];
    const end = Math.min(start + size[0], to);
    if (id[0] === ID_TRACK_TYPE) {
      const v = uint(b, start, end);
      t.type = v === 1 ? 'video' : v === 2 ? 'audio' : v === 17 ? 'subtitle' : 'other';
    } else if (id[0] === ID_LANGUAGE) t.language = text(b, start, end);
    else if (id[0] === ID_LANGUAGE_IETF) ietf = text(b, start, end);
    else if (id[0] === ID_NAME) t.name = text(b, start, end).trim();
    else if (id[0] === ID_FLAG_FORCED) t.forced = uint(b, start, end) === 1;
    p = start + size[0];
  }
  if (ietf) t.language = ietf;
  if (t.language === 'und') t.language = '';
  return t;
}

/** Tracks from the first bytes of an MKV file, in file order; [] if not found there. */
export function mkvTracks(b: Uint8Array): MkvTrack[] {
  const head = readId(b, 0);
  if (!head || head[0] !== ID_EBML) return [];
  let p = 0;
  // Walk top level, step into Segment, find Tracks before the first Cluster.
  while (p < b.length) {
    const id = readId(b, p);
    if (!id) return [];
    const size = readSize(b, p + id[1]);
    if (!size) return [];
    const start = p + id[1] + size[1];
    if (id[0] === ID_SEGMENT) {
      p = start;
      continue;
    }
    if (id[0] === ID_CLUSTER) return [];
    if (size[0] < 0) return [];
    if (id[0] === ID_TRACKS) {
      const end = Math.min(start + size[0], b.length);
      const out: MkvTrack[] = [];
      let q = start;
      while (q < end) {
        const eid = readId(b, q);
        if (!eid) break;
        const es = readSize(b, q + eid[1]);
        if (!es || es[0] < 0) break;
        const s0 = q + eid[1] + es[1];
        if (eid[0] === ID_TRACK_ENTRY) out.push(parseEntry(b, s0, Math.min(s0 + es[0], end)));
        q = s0 + es[0];
      }
      return out;
    }
    p = start + size[0];
  }
  return [];
}
