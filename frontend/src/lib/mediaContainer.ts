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

export function inspectWebmBuffer(buf: Uint8Array): 'video/webm' | 'audio/webm' | null {
  if (buf.length < 12 || buf[0] !== 0x1a || buf[1] !== 0x45 || buf[2] !== 0xdf || buf[3] !== 0xa3) return null;
  let pos = 0;
  let segmentStart = -1;
  let segmentEnd = buf.length;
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
              if (buf[vStart] === 1) hasVideo = true;
              else if (buf[vStart] === 2) hasAudio = true;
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
  return hasVideo ? 'video/webm' : hasAudio ? 'audio/webm' : null;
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
      boxSize = readUint32BE(buf, pos + 8) * 4294967296 + readUint32BE(buf, pos + 12);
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

async function inspectMp4File(file: File): Promise<'video/mp4' | 'audio/mp4' | null> {
  if (file.size < 12) return null;
  let pos = 0;
  let sawFtyp = false;
  let hasVideo = false;
  let hasAudio = false;

  while (pos + 8 <= file.size) {
    const hdr = new Uint8Array(await file.slice(pos, Math.min(file.size, pos + 16)).arrayBuffer());
    if (hdr.length < 8) break;
    const size32 = readUint32BE(hdr, 0);
    const type = readTag(hdr, 4);
    if (pos === 0) {
      if (type !== 'ftyp') return null;
      sawFtyp = true;
    }
    let header = 8;
    let boxSize = size32;
    if (size32 === 1) {
      if (hdr.length < 16) break;
      boxSize = readUint32BE(hdr, 8) * 4294967296 + readUint32BE(hdr, 12);
      header = 16;
    } else if (size32 === 0) {
      boxSize = file.size - pos;
    }
    if (boxSize < header) break;
    const boxEnd = Math.min(file.size, pos + boxSize);
    if (type === 'moov') {
      const moovBuf = new Uint8Array(await file.slice(pos + header, boxEnd).arrayBuffer());
      iterBoxes(moovBuf, 0, moovBuf.length, (tType, tStart, tEnd) => {
        if (tType !== 'trak') return;
        iterBoxes(moovBuf, tStart, tEnd, (mType, mStart, mEnd) => {
          if (mType !== 'mdia') return;
          iterBoxes(moovBuf, mStart, mEnd, (hType, hStart, hEnd) => {
            if (hType === 'hdlr' && hStart + 12 <= hEnd) {
              const handler = readTag(moovBuf, hStart + 8);
              if (handler === 'vide') hasVideo = true;
              else if (handler === 'soun') hasAudio = true;
            }
          });
        });
      });
      break;
    }
    if (boxEnd <= pos) break;
    pos = boxEnd;
  }
  if (!sawFtyp) return null;
  return hasVideo ? 'video/mp4' : hasAudio ? 'audio/mp4' : null;
}

/**
 * Inspects WebM or MP4/M4A file container tracks and returns the canonical MIME type,
 * or null if the container is malformed or has no audio/video tracks.
 */
export async function detectContainerMime(file: File): Promise<string | null> {
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (head.length < 4) return null;
  if (head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) {
    const slice = new Uint8Array(await file.slice(0, Math.min(file.size, 262144)).arrayBuffer());
    const fast = inspectWebmBuffer(slice);
    if (fast || file.size <= 262144) return fast;
    return inspectWebmBuffer(new Uint8Array(await file.arrayBuffer()));
  }
  if (head.length >= 12 && readTag(head, 4) === 'ftyp') {
    return inspectMp4File(file);
  }
  if (head.length >= 12 && readTag(head, 0) === 'RIFF' && readTag(head, 8) === 'WEBP') return 'image/webp';
  if (head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return 'image/jpeg';
  if (head.length >= 4 && head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47) return 'image/png';
  if (head.length >= 5 && String.fromCharCode(head[0], head[1], head[2], head[3], head[4]) === '%PDF-') return 'application/pdf';
  if (head.length >= 4 && readTag(head, 0) === 'OggS') return 'audio/ogg';
  return null;
}
