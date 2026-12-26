"""Private upload sanitizer. Only the scan worker mounts the request socket."""
import base64
import json
import os
from pathlib import Path
import re
import socket
import socketserver
import struct
import subprocess
import tempfile
from http.server import BaseHTTPRequestHandler

from PIL import Image, ImageOps, UnidentifiedImageError

SOCKET = '/run/kalya/scan.sock'
MIB = 1024 * 1024
LIMITS = {'image/jpeg': 5, 'application/pdf': 10, 'video/mp4': 25, 'video/webm': 25,
          'audio/mp4': 5, 'audio/webm': 5, 'audio/ogg': 5}
Image.MAX_IMAGE_PIXELS = 25_000_000


class Rejected(Exception):
    pass


def antivirus(data):
    with socket.create_connection(('clamav', 3310), timeout=10) as conn:
        conn.sendall(b'zINSTREAM\0')
        for start in range(0, len(data), 65536):
            chunk = data[start:start + 65536]
            conn.sendall(struct.pack('!I', len(chunk)) + chunk)
        conn.sendall(b'\0\0\0\0')
        reply = bytearray()
        while len(reply) < 4096:
            chunk = conn.recv(4096)
            if not chunk:
                break
            reply.extend(chunk)
            if b'\0' in chunk:
                break
        result = bytes(reply).rstrip(b'\0\n')
    if result.endswith(b' FOUND'):
        raise Rejected()
    if result != b'stream: OK':
        raise RuntimeError('Antivirus unavailable')


def convert(args, timeout=30):
    result = subprocess.run(args, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                            stderr=subprocess.DEVNULL, timeout=timeout, env={'PATH': '/usr/bin', 'LC_ALL': 'C'})
    if result.returncode < 0:
        raise RuntimeError('Converter unavailable')
    if result.returncode:
        raise Rejected()
    return result.stdout


def pdf(source, output):
    info = convert(['pdfinfo', source], 5)
    pages = re.search(rb'^Pages:\s+(\d+)', info, re.M)
    if not pages or not 1 <= int(pages[1]) <= 40 or re.search(rb'^Encrypted:\s+yes', info, re.M):
        raise Rejected()
    # Render pages into a new PDF so scripts, forms and embedded files cannot carry over.
    convert(['pdftoppm', '-scale-to', '1440', '-jpeg', source, source.parent / 'page'])
    files = sorted(source.parent.glob('page-*.jpg'))
    if len(files) != int(pages[1]) or sum(p.stat().st_size for p in files) > 10*MIB:
        raise Rejected()
    convert(['img2pdf', '-o', output, *files], 10)


def transcode(source, output, mime):
    kind, ext = mime.split('/')
    demux = {'mp4': 'mov', 'webm': 'matroska', 'ogg': 'ogg'}[ext]
    args = ['ffmpeg', '-nostdin', '-v', 'error', '-xerror', '-protocol_whitelist', 'file',
            '-threads', '2', '-filter_threads', '1', '-f', demux, '-i', source,
            '-map_metadata', '-1', '-map_chapters', '-1', '-sn', '-dn']
    if kind == 'video':
        args += ['-map', '0:v:0', '-map', '0:a:0?', '-vf',
                 r'scale=w=min(1280\,iw):h=min(1280\,ih):force_original_aspect_ratio=decrease:force_divisible_by=2',
                 '-pix_fmt', 'yuv420p', '-threads', '2']
        args += (['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '26'] if ext == 'mp4'
                 else ['-c:v', 'libvpx-vp9', '-deadline', 'realtime', '-cpu-used', '6', '-b:v', '1M'])
    else:
        args += ['-map', '0:a:0', '-vn']
    args += ['-c:a', 'aac' if ext == 'mp4' else 'libopus', '-b:a', '96k', '-ac', '2',
             '-map_metadata:s', '-1', '-f', ext, output]
    convert(args, 48)


def sanitize(data, mime):
    antivirus(data)
    with tempfile.TemporaryDirectory() as directory:
        source, output = Path(directory) / 'input', Path(directory) / 'output'
        source.write_bytes(data)
        if mime == 'image/jpeg':
            try:
                with Image.open(source, formats=['JPEG']) as image:
                    if image.width * image.height > Image.MAX_IMAGE_PIXELS:
                        raise Rejected()
                    rgb = ImageOps.exif_transpose(image).convert('RGB')
                    rgb.info.clear()
                    rgb.save(output, 'JPEG', quality=87)
            except (UnidentifiedImageError, Image.DecompressionBombError, ValueError) as exc:
                raise Rejected() from exc
            except OSError as exc:
                if exc.errno is not None:
                    raise
                raise Rejected() from exc
        elif mime == 'application/pdf':
            pdf(source, output)
        else:
            transcode(source, output, mime)
        if not 0 < output.stat().st_size <= LIMITS[mime]*MIB:
            raise Rejected()
        clean = output.read_bytes()
    antivirus(clean)
    return base64.b64encode(clean).decode('ascii')


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        self.connection.settimeout(90)
        asset = self.headers.get('X-Asset-ID', '')
        mime = self.headers.get('Content-Type', '')
        length = self.headers.get('Content-Length', '')
        if (self.path != '/scan' or not re.fullmatch('[0-9a-fA-F-]{36}', asset)
                or mime not in LIMITS or not re.fullmatch('[0-9]{1,8}', length)
                or not 0 < int(length) <= LIMITS[mime]*MIB):
            self.send_error(400)
            return
        try:
            data = self.rfile.read(int(length))
            if len(data) != int(length):
                raise RuntimeError()
            result = dict(id=asset, status='clean', mime=mime, sanitized=True, base64=sanitize(data, mime))
        except Rejected:
            result = dict(id=asset, status='rejected')
        except subprocess.TimeoutExpired:
            result = dict(id=asset, status='rejected')
        except Exception:
            self.send_error(503)
            return
        body = json.dumps(result).encode()
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)


if __name__ == '__main__':
    Path(SOCKET).unlink(missing_ok=True)
    os.umask(0o077)
    with socketserver.UnixStreamServer(SOCKET, Handler) as server:
        server.serve_forever()
