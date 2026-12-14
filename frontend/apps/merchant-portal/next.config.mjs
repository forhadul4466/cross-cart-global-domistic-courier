import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dirname = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Vercel uses its own Next.js builder; standalone output is for Docker.
  output: process.env.VERCEL ? undefined : 'standalone',
  outputFileTracingRoot: path.join(dirname, '../..'),
  transpilePackages: [
    '@crosscart/auth',
    '@crosscart/api-client',
    '@crosscart/constants',
    '@crosscart/hooks',
    '@crosscart/permissions',
    '@crosscart/socket',
    '@crosscart/types',
    '@crosscart/ui',
    '@crosscart/utils',
    '@crosscart/config',
  ],
  env: {
    // Live API by default; NEXT_PUBLIC_* env vars are baked at build time, so
    // the fallback must also point at the live server.
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL || 'https://lccg.onrender.com/api/v1',
    NEXT_PUBLIC_SOCKET_URL: process.env.NEXT_PUBLIC_SOCKET_URL || 'https://lccg.onrender.com',
    NEXT_PUBLIC_UPLOAD_URL: process.env.NEXT_PUBLIC_UPLOAD_URL || 'https://lccg.onrender.com/uploads',
  },
  experimental: {
    optimizePackageImports: ['@crosscart/ui', 'lucide-react', 'recharts', 'date-fns'],
  },
};

export default nextConfig;
