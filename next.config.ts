import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  outputFileTracingIncludes: {
    '/api/documents/**': ['./private-document-authority.cjs'],
  },
  turbopack: {
    root: process.cwd(),
  },
  async headers() {
    return [{source: '/:path*', headers: [{key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups'}]}]
  },
}

export default nextConfig
