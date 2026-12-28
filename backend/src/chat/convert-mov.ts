import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { execFile } from 'node:child_process';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { promisify } from 'node:util';

let converting = false;
export async function convertMov(input: Buffer): Promise<Buffer> {
  if (converting) throw new ServiceUnavailableException('Video converter busy. Try sending again shortly.');
  converting = true;
  let dir: string | undefined;
  try {
    dir = await mkdtemp(join(tmpdir(), 'kalya-mov-'));
    const source = join(dir, 'in.mov');
    const target = join(dir, 'out.mp4');
    await writeFile(source, input, { mode: 0o600 });
    await promisify(execFile)(process.env.FFMPEG_PATH || 'ffmpeg', [
      '-nostdin','-v','error','-protocol_whitelist','file','-f','mov','-enable_drefs','0',
      '-threads','1','-max_pixels','16777216','-i',source,'-map','0:v:0','-map','0:a:0?',
      '-map_metadata','-1','-map_chapters','-1','-vf',
      "scale=w='min(1280,iw)':h='min(1280,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2:flags=bicubic,format=yuv420p",
      '-c:v','libx264','-threads','2','-preset','veryfast','-crf','24','-c:a','aac',
      '-movflags','+faststart','-fs','27262976',target
    ], { timeout: 90000, killSignal: 'SIGKILL', windowsHide: true });
    const result = await readFile(target);
    if (result.length >= 25*1048576) throw new Error();
    return result;
  } catch {
    throw new BadRequestException('Could not convert this MOV. Try a shorter clip or export as MP4.');
  } finally {
    converting = false;
    if (dir) await rm(dir, { recursive: true, force: true });
  }
}
