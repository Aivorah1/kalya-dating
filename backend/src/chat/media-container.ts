export type ContainerMime = 'video/webm' | 'audio/webm' | 'video/mp4' | 'audio/mp4';

function readVintId(buf: Uint8Array, pos: number): { id: number; len: number } | null {
  if (pos >= buf.length) return null;
  const first = buf[pos];
  if (first === 0) return null;
  let mask = 0x80;
  let len = 1;
  while (len <= 4 && (first & mask) === 0) {
    mask >>= 1;
    len++;
  }
  if (len > 4 || pos + len > buf.length) return null;
  let id = 0;
  for (let i = 0; i < len; i++) id = id * 256 + buf[pos + i];
  return { id, len };
}

function readVintSize(buf: Uint8Array, pos: number): { size: number; len: number; unknown: boolean } | null {
  if (pos >= buf.length) return null;
  const first = buf[pos];
  if (first === 0) return null;
  let mask = 0x80;
  let len = 1;
  while (len <= 8 && (first & mask) === 0) {
    mask >>= 1;
    len++;
  }
  if (len > 8 || pos + len > buf.length) return null;
  let size = first & ~mask;
  let allOnes = size === mask - 1;
  for (let i = 1; i < len; i++) {
    const b = buf[pos + i];
    if (b !== 0xff) allOnes = false;
    size = size * 256 + b;
  }
  return { size, len, unknown: allOnes };
}

/**
 * Inspect WebM (EBML/Matroska) container tracks to distinguish audio-only WebM
 * from video WebM (with or without audio). Returns null if malformed or trackless.
 */
export function inspectWebm(buf: Uint8Array): 'video/webm' | 'audio/webm' | null {
  if (buf.length < 12 || buf[0] !== 0x1a || buf[1] !== 0x45 || buf[2] !== 0xdf || buf[3] !== 0xa3) {
    return null;
  }
  let pos = 0;
  let segmentEnd = buf.length;
  let segmentStart = -1;

  while (pos < buf.length) {
    const idRes = readVintId(buf, pos);
    if (!idRes) break;
    const sizeRes = readVintSize(buf, pos + idRes.len);
    if (!sizeRes) break;
    const dataStart = pos + idRes.len + sizeRes.len;
    const dataEnd = sizeRes.unknown ? buf.length : Math.min(buf.length, dataStart + sizeRes.size);
    if (dataEnd < dataStart) break;
    if (idRes.id === 0x18538067) {
      segmentStart = dataStart;
      segmentEnd = dataEnd;
      break;
    }
    if (dataEnd <= pos) break;
    pos = dataEnd;
  }
  if (segmentStart < 0) return null;

  let hasVideo = false;
  let hasAudio = false;
  pos = segmentStart;

  while (pos < segmentEnd) {
    const idRes = readVintId(buf, pos);
    if (!idRes) break;
    const sizeRes = readVintSize(buf, pos + idRes.len);
    if (!sizeRes) break;
    const dataStart = pos + idRes.len + sizeRes.len;
    const dataEnd = sizeRes.unknown ? segmentEnd : Math.min(segmentEnd, dataStart + sizeRes.size);
    if (dataEnd < dataStart) break;

    if (idRes.id === 0x1654ae6b) {
      // Tracks element
      let tPos = dataStart;
      while (tPos < dataEnd) {
        const tId = readVintId(buf, tPos);
        if (!tId) break;
        const tSize = readVintSize(buf, tPos + tId.len);
        if (!tSize) break;
        const teStart = tPos + tId.len + tSize.len;
        const teEnd = tSize.unknown ? dataEnd : Math.min(dataEnd, teStart + tSize.size);
        if (teEnd < teStart) break;

        if (tId.id === 0xae) {
          // TrackEntry
          let ePos = teStart;
          while (ePos < teEnd) {
            const eId = readVintId(buf, ePos);
            if (!eId) break;
            const eSize = readVintSize(buf, ePos + eId.len);
            if (!eSize) break;
            const vStart = ePos + eId.len + eSize.len;
            const vEnd = eSize.unknown ? teEnd : Math.min(teEnd, vStart + eSize.size);
            if (vEnd < vStart) break;
            if (eId.id === 0x83 && vStart < vEnd) {
              const trackType = buf[vStart];
              if (trackType === 1) hasVideo = true;
              else if (trackType === 2) hasAudio = true;
            }
            if (vEnd <= ePos) break;
            ePos = vEnd;
          }
        }
        if (teEnd <= tPos) break;
        tPos = teEnd;
      }
      break;
    }
    if (dataEnd <= pos) break;
    pos = dataEnd;
  }

  if (hasVideo) return 'video/webm';
  if (hasAudio) return 'audio/webm';
  return null;
}

function readUint32BE(buf: Uint8Array, pos: number): number {
  return ((buf[pos] << 24) | (buf[pos + 1] << 16) | (buf[pos + 2] << 8) | buf[pos + 3]) >>> 0;
}

function readTag(buf: Uint8Array, pos: number): string {
  return String.fromCharCode(buf[pos], buf[pos + 1], buf[pos + 2], buf[pos + 3]);
}

function iterBoxes(buf: Uint8Array, start: number, end: number, fn: (type: string, payloadStart: number, boxEnd: number) => void) {
  let pos = start;
  while (pos + 8 <= end) {
    const size32 = readUint32BE(buf, pos);
    const type = readTag(buf, pos + 4);
    let header = 8;
    let boxSize = size32;
    if (size32 === 1) {
      if (pos + 16 > end) break;
      const hi = readUint32BE(buf, pos + 8);
      const lo = readUint32BE(buf, pos + 12);
      boxSize = hi * 4294967296 + lo;
      header = 16;
    } else if (size32 === 0) {
      boxSize = end - pos;
    }
    if (boxSize < header) break;
    const boxEnd = Math.min(end, pos + boxSize);
    fn(type, pos + header, boxEnd);
    if (boxEnd <= pos) break;
    pos = boxEnd;
  }
}

/**
 * Inspect ISOBMFF (MP4/M4A) moov/trak/mdia/hdlr boxes to distinguish audio-only
 * MP4/M4A from video MP4. Returns null if malformed or missing media tracks.
 */
export function inspectMp4(buf: Uint8Array): 'video/mp4' | 'audio/mp4' | null {
  if (buf.length < 12 || readTag(buf, 4) !== 'ftyp') return null;
  let hasVideo = false;
  let hasAudio = false;

  iterBoxes(buf, 0, buf.length, (type, pStart, pEnd) => {
    if (type !== 'moov') return;
    iterBoxes(buf, pStart, pEnd, (tType, tStart, tEnd) => {
      if (tType !== 'trak') return;
      iterBoxes(buf, tStart, tEnd, (mType, mStart, mEnd) => {
        if (mType !== 'mdia') return;
        iterBoxes(buf, mStart, mEnd, (hType, hStart, hEnd) => {
          if (hType === 'hdlr' && hStart + 12 <= hEnd) {
            const handler = readTag(buf, hStart + 8);
            if (handler === 'vide') hasVideo = true;
            else if (handler === 'soun') hasAudio = true;
          }
        });
      });
    });
  });

  if (hasVideo) return 'video/mp4';
  if (hasAudio) return 'audio/mp4';
  return null;
}
