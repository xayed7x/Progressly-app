// next.config.mjs
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/** @type {import('next').NextConfig} */
const nextConfig = {
  eslint: {
    ignoreDuringBuilds: true,
  },
  // Add this line to resolve the lockfile warning
  outputFileTracingRoot: path.resolve(__dirname, '../'),
  // Pages that no longer exist go to the landing page (signed-in users continue to Home from there).
  async redirects() {
    return ['/features', '/contact', '/auth/verify', '/dashboard/insights', '/onboarding'].map((source) => ({
      source,
      destination: '/',
      permanent: true,
    }));
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**.googleusercontent.com',
      },
      {
        protocol: 'https',
        hostname: '**.supabase.co',
      },
      {
        protocol: 'https',
        hostname: '**.supabase.in',
      },
    ],
  },
};

export default nextConfig;
