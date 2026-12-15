import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dirname = path.dirname(fileURLToPath(import.meta.url));

const RETIRED_LCCG_HOSTS = new Set([
  'lccg.onrender.com',
  'lccg-1.onrender.com',
  'lccg-2.onrender.com',
  'lccg-3.onrender.com',
  'lccg-4.onrender.com',
  'lccg-5.onrender.com',
  'lccg-main.onrender.com',
]);

const pickLiveUrl = (value, fallback, targetOrigin) => {
  const source = value || fallback;
  try {
    const parsed = new URL(source);
    if (!RETIRED_LCCG_HOSTS.has(parsed.hostname.toLowerCase())) return source;
    return `${targetOrigin}${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return source;
  }
};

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
    // Live load-balanced API by default; NEXT_PUBLIC_* env vars are baked at
    // build time, so stale Vercel values on retired lccg hosts are migrated.
    NEXT_PUBLIC_API_URL: pickLiveUrl(
      process.env.NEXT_PUBLIC_API_URL,
      'https://cross-cart-local-load-balancer.onrender.com/api/v1',
      'https://cross-cart-local-load-balancer.onrender.com'
    ),
    NEXT_PUBLIC_SOCKET_URL: pickLiveUrl(
      process.env.NEXT_PUBLIC_SOCKET_URL,
      'https://cross-cart-global-domistic-courier-j9zn.onrender.com',
      'https://cross-cart-global-domistic-courier-j9zn.onrender.com'
    ),
    NEXT_PUBLIC_UPLOAD_URL: pickLiveUrl(
      process.env.NEXT_PUBLIC_UPLOAD_URL,
      'https://cross-cart-global-domistic-courier-j9zn.onrender.com/uploads',
      'https://cross-cart-global-domistic-courier-j9zn.onrender.com'
    ),
  },
  experimental: {
    optimizePackageImports: ['@crosscart/ui', 'lucide-react', 'recharts', 'date-fns'],
  },
};

export default nextConfig;
