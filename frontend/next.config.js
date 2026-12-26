// Stop a privileged Supabase key from being compiled into browser bundles.
for (const [name,value] of Object.entries(process.env)) {
  if (!name.startsWith('NEXT_PUBLIC_') || !value) continue;
  let privileged=value.includes('sb_secret_') || /SERVICE_ROLE|PRIVATE_KEY|PASSWORD|DATABASE_URL|SECRET/.test(name);
  if(value.startsWith('eyJ')){
    try { privileged ||= JSON.parse(Buffer.from(value.split('.')[1],'base64url')).role==='service_role'; }
    catch { privileged=true; }
  }
  if(privileged)throw Error('Remove private credentials from public build variables.');
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '*.supabase.co',
      },
    ],
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-XSS-Protection', value: '1; mode=block' },
        ],
      },
    ];
  },
};

module.exports = nextConfig;
