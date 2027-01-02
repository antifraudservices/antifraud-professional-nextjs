import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  poweredByHeader: false,
  outputFileTracingIncludes: {
    '/api/documents/**': ['./private-document-authority.cjs'],
  },
  turbopack: {
    root: process.cwd(),
  },
  async headers() {
    return [{
      source: '/:path*',
      headers: [
        {key: 'Content-Security-Policy', value: "object-src 'none'; base-uri 'none'; frame-ancestors 'none'"},
        {key: 'X-Content-Type-Options', value: 'nosniff'},
        {key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin'},
        {key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups'},
      ],
    }]
  },
}

export default nextConfig
