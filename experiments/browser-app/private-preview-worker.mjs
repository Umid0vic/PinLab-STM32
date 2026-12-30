// Gate every static asset with a project-specific secret. The emulator and
// compiler execute in the browser; this Worker performs no simulation.
const encoder = new TextEncoder()

async function authorized(request, expected) {
  const header = request.headers.get('Authorization')
  if (!header || !/^[0-9a-f]{64}$/.test(expected ?? '')) return false
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(header)))
  let difference = 0
  for (let index = 0; index < bytes.length; index++) {
    difference |= bytes[index] ^ Number.parseInt(expected.slice(index * 2, index * 2 + 2), 16)
  }
  return difference === 0
}

export default {
  async fetch(request, env) {
    if (!await authorized(request, env.PINLAB_PREVIEW_DIGEST)) {
      return new Response('PinLab private preview. Sign in to continue.', {
        status: 401,
        headers: {
          'WWW-Authenticate': 'Basic realm="PinLab private preview", charset="UTF-8"',
          'Cache-Control': 'no-store',
          'X-Robots-Tag': 'noindex, nofollow',
        },
      })
    }
    if (!['GET', 'HEAD'].includes(request.method)) return new Response('Method not allowed.', { status: 405 })
    const response = await env.ASSETS.fetch(request)
    const headers = new Headers(response.headers)
    headers.set('Cache-Control', 'private, max-age=0, must-revalidate')
    headers.set('X-Content-Type-Options', 'nosniff')
    headers.set('X-Robots-Tag', 'noindex, nofollow')
    headers.set('Referrer-Policy', 'no-referrer')
    headers.set('Content-Security-Policy', "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; worker-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'")
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers })
  },
}
