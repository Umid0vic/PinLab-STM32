// Gate every static asset with a project-specific secret. The emulator and
// compiler execute in the browser; this Worker performs no simulation.
const encoder = new TextEncoder()
const sessionSeconds = 7 * 24 * 60 * 60
const cookieName = '__Host-pinlab-preview'
const loginPath = '/__pinlab_login'

function hex(bytes) {
  return Array.from(new Uint8Array(bytes), value => value.toString(16).padStart(2, '0')).join('')
}
function equal(left, right) {
  if (left.length !== right.length) return false
  let difference = 0
  for (let index = 0; index < left.length; index++) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index)
  }
  return difference === 0
}
async function validCredentials(header, expected) {
  return Boolean(header && /^[0-9a-f]{64}$/.test(expected ?? '') &&
    equal(hex(await crypto.subtle.digest('SHA-256', encoder.encode(header))), expected))
}
async function signature(payload, secret) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return hex(await crypto.subtle.sign('HMAC', key, encoder.encode(payload)))
}
async function validSession(request, secret) {
  if (!/^[0-9a-f]{64}$/.test(secret ?? '')) return false
  const cookie = (request.headers.get('Cookie') ?? '').split(';').map(value => value.trim())
    .find(value => value.startsWith(cookieName + '='))?.slice(cookieName.length + 1)
  const match = cookie?.match(/^(\d{10})\.([0-9a-f]{32})\.([0-9a-f]{64})$/)
  if (!match || Number(match[1]) <= Math.floor(Date.now() / 1000)) return false
  return equal(await signature(`${match[1]}.${match[2]}`, secret), match[3])
}
async function newSession(secret) {
  const expiry = Math.floor(Date.now() / 1000) + sessionSeconds
  const payload = `${expiry}.${hex(crypto.getRandomValues(new Uint8Array(16)))}`
  return `${cookieName}=${payload}.${await signature(payload, secret)}; Path=/; Max-Age=${sessionSeconds}; Secure; HttpOnly; SameSite=Strict`
}
function loginPage(error = false) {
  return new Response(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Sign in · PinLab</title><style>
:root{color-scheme:dark;font-family:system-ui,sans-serif;background:#10182d;color:#e5eeff}*{box-sizing:border-box}body{display:grid;min-height:100vh;place-items:center;margin:0;padding:24px}main{width:min(100%,380px);background:#19243e;border:1px solid #35435e;border-radius:16px;padding:32px}h1{font-size:29px;margin:0 0 8px}p{color:#bac9e5;line-height:1.55;margin:0 0 24px}label{display:block;font-size:14px;margin:16px 0 7px}input,button{width:100%;font:inherit;border-radius:8px;padding:12px}input{border:1px solid #465a7e;background:#10182d;color:#e5eeff}button{margin-top:22px;background:#ff9232;border:0;color:#10182d;font-weight:700;cursor:pointer}.error{color:#ffbfa2;margin:16px 0 0;font-size:14px}</style></head>
<body><main><h1>PinLab</h1><p>Sign in to your private STM32 learning lab.</p><form method="post" action="${loginPath}"><label for="username">Username</label><input id="username" name="username" autocomplete="username" value="pinlab" required><label for="password">Password</label><input id="password" name="password" type="password" autocomplete="current-password" required><button type="submit">Sign in</button>${error ? '<p class="error" role="alert">Incorrect username or password.</p>' : ''}</form></main></body></html>`, {
    status: error ? 401 : 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
      'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff',
    },
  })
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    const secret = env.PINLAB_PREVIEW_DIGEST
    if (url.pathname === loginPath && request.method === 'POST') {
      const origin = request.headers.get('Origin')
      const sameOrigin = origin === url.origin ||
        ((!origin || origin === 'null') && request.headers.get('Sec-Fetch-Site') === 'same-origin')
      if (!sameOrigin || Number(request.headers.get('Content-Length') || 0) > 4096 ||
          !request.headers.get('Content-Type')?.startsWith('application/x-www-form-urlencoded')) {
        return new Response('Invalid sign-in request.', { status: 400 })
      }
      const body = await request.text()
      if (body.length > 4096) return new Response('Invalid sign-in request.', { status: 400 })
      const form = new URLSearchParams(body)
      const username = form.get('username') ?? ''
      const password = form.get('password') ?? ''
      const raw = encoder.encode(`${username}:${password}`)
      const header = 'Basic ' + btoa(String.fromCharCode(...raw))
      if (!await validCredentials(header, secret)) return loginPage(true)
      return new Response(null, { status: 303, headers: {
        Location: '/', 'Set-Cookie': await newSession(secret), 'Cache-Control': 'no-store',
      } })
    }
    if (!await validCredentials(request.headers.get('Authorization'), secret) && !await validSession(request, secret)) {
      if (request.method === 'GET' && url.pathname === '/') return loginPage()
      return new Response('PinLab private preview. Sign in to continue.', {
        status: 401,
        headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' },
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
