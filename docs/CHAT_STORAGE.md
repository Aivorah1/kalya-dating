# Chat files

## Setup

Enable Supabase Storage before applying migration 026. With local Supabase, enable the storage service in the CLI config. Apply migration 025 first if upgrading from 024. The fresh installer includes both. The database-only installation drill skips bucket creation when the Storage schema is absent.

Verify that the kalya-chat bucket is private, accepts 26,214,400 bytes and has no broad client read or write policies. The deployment must permit direct browser requests to the project Storage endpoint. Run the API and client against the same project. Update them together because the response for new files includes a signed URL. Retain the bucket and database records together when backing up or reverting. Older API versions cannot read new object references.

The backend Docker image installs FFmpeg. For a native Node process install FFmpeg with libx264 and AAC support on PATH or set FFMPEG_PATH to the executable. Each API process converts one MOV at a time. A busy response can be retried. Conversion has a 90 second timeout and scales to fit 1280 pixels. HEIC/HEIF decoding runs in the browser and sends a JPEG. Support depends on the source codec. Limits are 5 MiB for images and audio, 10 MiB for PDF, and 25 MiB for video.

## Delivery

The API checks the conversation before issuing an upload ticket. Clients upload to incoming/ using a signed token. The API downloads the object, checks its size and SHA-256, validates the format and re-encodes photos or converts MOV. It saves a separate private object and publishes its reference and chat message in one database transaction. Retrying the ticket returns the existing message. Only the small reference goes through the database RPC. The API still buffers the binary file and needs sufficient RAM for concurrent requests.

New files skip malware scanning. Signature checks do not guarantee a safe file. PDFs are download-only. Profile photo moderation is unchanged. Previous database attachments remain accessible through the legacy read path. The API checks authorization before issuing each 60-second download URL. Previously issued links may remain usable for their remaining lifetime. Keep signed links out of logs.

Every ten minutes the running API removes up to 100 incoming or unreferenced objects older than fifteen minutes. Monitor cleanup warnings and bucket usage. The ten-minute database publication deadline applies even if a storage token is still valid.

## Local verification

With the local QA URL, anon key, service role key and FFmpeg configured, run from backend:

    npm run build
    node --test --test-concurrency=1 test/private-media-local.cjs test/phase8-local.cjs test/release-local.cjs

The private media test uses temporary accounts and generated fixtures. The maximum-size fixture contains playable MP4 video plus a standards-compliant free box to reach exactly 25 MiB. It checks transport size and decoding. Also exercise a high-bitrate phone recording and concurrent sends on staging before production rollout.
