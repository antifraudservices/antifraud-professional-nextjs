// Flow contract: the normal Next route table protects documents and pages
// against framing and MIME sniffing, and preserves authentication popups.
import {expect, test} from 'vitest'
import config from '../../next.config'

test('applies the browser security policy to the portal and its document routes', async () => {
  const routes = await config.headers?.()
  const globalRule = routes?.find(rule => rule.source === '/:path*' && !rule.has)
  const headers = new Headers(globalRule?.headers.map(({key, value}) => [key, value]))
  expect(headers.get('content-security-policy')).toBe("object-src 'none'; base-uri 'none'; frame-ancestors 'none'")
  expect(headers.get('x-content-type-options')).toBe('nosniff')
  expect(headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin')
  expect(headers.get('cross-origin-opener-policy')).toBe('same-origin-allow-popups')
  expect(config.poweredByHeader).toBe(false)
})
