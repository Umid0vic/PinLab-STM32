import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { test, before } from 'node:test'
import { strFromU8, unzipSync } from 'fflate'
import { createApi } from '../engine/js/api.mjs'
import { hexText } from '../engine/js/firmware.mjs'
import { testRuntime } from './runtime.mjs'

const encoder = new TextEncoder()
const decoder = new TextDecoder()
const json = body => encoder.encode(JSON.stringify(body))
const bodyOf = response => JSON.parse(decoder.decode(response.bytes))
const digest = data => createHash('sha256').update(data).digest('hex')
const base64 = data => Buffer.from(data).toString('base64')
const rawImage = Uint8Array.from(await readFile(new URL('../sample/bluepill.bin', import.meta.url)))
const source = '#include "lab.h"\nint main(void) { serialBegin(115200); serialPrint("Hello, worker!\\n"); return 0; }'
const halSource = await readFile(new URL('../examples/15-hal-blink.c', import.meta.url), 'utf8')
let api
before(async () => { ({ api } = await testRuntime()) })
const post = (path, body, target = api) => target.dispatch(path, 'POST', json(body))
const get = (path, target = api) => target.dispatch(path, 'GET', new Uint8Array())
const remove = (path, target = api) => target.dispatch(path, 'DELETE', new Uint8Array())
const tick = (id, ms, inputs = {}, target = api) => post('/api/board/' + id, { ms, inputs }, target)

function checkJSON(response, status = 200) {
  assert.equal(response.status, status, decoder.decode(response.bytes))
  assert.equal(response.contentType, 'application/json')
  return bodyOf(response)
}
function checkError(response, status, pattern) {
  const body = checkJSON(response, status)
  assert.equal(typeof body.detail, 'string')
  assert.ok(body.detail.length > 0)
  if (pattern) assert.match(body.detail, pattern)
}

test('build, tick, ELF download, safe worker buffer transfer and release', async () => {
  const built = checkJSON(await post('/api/build', { source }))
  assert.equal(typeof built.id, 'string')
  assert.equal(built.digest, null)
  assert.ok(built.size > 0)
  assert.equal(built.warnings, '')
  const frame = checkJSON(await tick(built.id, 100))
  assert.equal(frame.stopped, true)
  assert.equal(frame.error, '')
  assert.equal(frame.serial, 'Hello, worker!\n')
  const result = await get(`/api/firmware/${built.id}`)
  assert.equal(result.status, 200)
  assert.equal(result.contentType, 'application/octet-stream')
  assert.deepEqual([...result.bytes.subarray(0, 4)], [0x7f, 69, 76, 70])
  const copy = structuredClone(result.bytes, { transfer: [result.bytes.buffer] })
  assert.equal(result.bytes.byteLength, 0)
  // The worker transfers each download buffer, but the machine's ELF remains valid.
  const again = await get(`/api/firmware/${built.id}`)
  assert.deepEqual(again.bytes, copy)
  assert.equal(checkJSON(await tick(built.id, 0)).error, '')
  checkError(await get(`/api/flash-kit/${built.id}`), 400, /board firmware/)
  assert.equal((await remove(`/api/board/${built.id}`)).status, 204)
  assert.equal((await remove(`/api/board/${built.id}`)).status, 204)
  checkError(await tick(built.id, 0), 410, /session expired/)
  checkError(await get(`/api/firmware/${built.id}`), 410, /session expired/)
})

test('raw BIN and HEX import, complete flash image, raw session and flash kit', async () => {
  const full = new Uint8Array(64 * 1024).fill(255)
  full.set(rawImage)
  for (const [kind, data] of [['bin', full], ['hex', encoder.encode(hexText(full))]]) {
    const imported = checkJSON(await api.dispatch(`/api/cube/import?kind=${kind}`, 'POST', data))
    assert.equal(imported.projectType, kind.toUpperCase())
    assert.equal(imported.size, full.length)
    assert.equal(imported.image, base64(full))
    assert.equal(imported.digest, digest(full))
    assert.equal(imported.stack, 0x20005000)
    assert.ok(imported.reset & 1)
    assert.match(imported.warnings[0], /starts at reset/)
  }
  const built = checkJSON(await post('/api/build', { image: base64(rawImage) }))
  assert.equal(built.digest, digest(rawImage))
  assert.equal(built.size, rawImage.length)
  const frame = checkJSON(await tick(built.id, 0))
  assert.equal(frame.line, 0)
  assert.equal(frame.registers.sp, 0x20005000)
  checkError(await get(`/api/firmware/${built.id}`), 400, /no source build/)
  const kit = await get(`/api/flash-kit/${built.id}`)
  assert.equal(kit.contentType, 'application/zip')
  assert.equal(kit.status, 200)
  const zip = unzipSync(kit.bytes)
  assert.deepEqual(zip['BluePill/bluepill.bin'], rawImage)
  assert.equal(strFromU8(zip['BluePill/bluepill.sha256']).trim(), digest(rawImage))
  assert.match(strFromU8(zip['BluePill/bluepill.hex']), /^:020000040800F2/)
  assert.ok(zip['BluePill/flash_bluepill.mjs'])
  assert.ok(!Object.keys(zip).some(name => name.endsWith('.py')))
  structuredClone(kit.bytes, { transfer: [kit.bytes.buffer] })
  const another = await get(`/api/flash-kit/${built.id}`)
  assert.deepEqual(unzipSync(another.bytes)['BluePill/bluepill.bin'], rawImage)
  await remove(`/api/board/${built.id}`)
})

test('HAL source build, ELF import, driver source and project archive routes', async () => {
  const built = checkJSON(await post('/api/build', { source: halSource }))
  assert.match(built.digest, /^[0-9a-f]{64}$/)
  const downloaded = await get(`/api/firmware/${built.id}`)
  const imported = checkJSON(await api.dispatch('/api/cube/import?kind=elf', 'POST', downloaded.bytes))
  assert.equal(imported.digest, built.digest)
  assert.equal(imported.size, built.size)
  const kit = unzipSync((await get(`/api/flash-kit/${built.id}`)).bytes)
  assert.equal(digest(kit['BluePill/bluepill.bin']), built.digest)
  assert.equal(strFromU8((await get('/api/lab.h')).bytes).includes('serialBegin'), true)
  const driver = await get('/api/drivers/stm32f1xx_hal_i2c.h')
  assert.equal(driver.status, 200)
  assert.equal(driver.contentType, 'text/plain')
  assert.match(strFromU8(driver.bytes), /stm32f1xx_hal_i2c.h/)
  checkError(await get('/api/drivers/unknown.h'), 404, /Unknown simulator request/)
  const exported = await post('/api/export', { source: halSource })
  assert.equal(exported.contentType, 'application/zip')
  const files = unzipSync(exported.bytes)
  assert.equal(strFromU8(files['BluePill/Core/Src/main.c']), halSource)
  assert.ok(files['BluePill/Makefile'])
  const sample = await get('/api/cube/example')
  assert.equal(sample.status, 200)
  const project = checkJSON(await api.dispatch('/api/cube/import?kind=zip', 'POST', sample.bytes))
  assert.equal(typeof project.source, 'string')
  assert.ok(project.source.trim())
  const manifest = json({ source: project.source, files: project.files })
  const request = new Uint8Array(4 + manifest.length + sample.bytes.length)
  new DataView(request.buffer).setUint32(0, manifest.length, true)
  request.set(manifest, 4)
  request.set(sample.bytes, 4 + manifest.length)
  const archive = await api.dispatch('/api/cube/export', 'POST', request)
  assert.equal(archive.status, 200, decoder.decode(archive.bytes))
  assert.equal(archive.contentType, 'application/zip')
  assert.ok(Object.keys(unzipSync(archive.bytes)).some(name => name.endsWith('/Core/Src/main.c')))
  await remove(`/api/board/${built.id}`)
})

test('malformed build requests, compiler validation and unknown routes', async () => {
  for (const bytes of [encoder.encode('{'), Uint8Array.of(0xff), json(null), json([]), json('bad')]) {
    checkError(await api.dispatch('/api/build', 'POST', bytes), 400)
  }
  checkError(await post('/api/build', {}), 400, /main.c/)
  checkError(await post('/api/build', { image: '???' }), 400, /base64/)
  checkError(await post('/api/build', { image: base64(rawImage), source }), 400, /firmware image or C source/)
  checkError(await post('/api/build', { source: 'a'.repeat(131073) }), 400, /128 KiB/)
  checkError(await post('/api/build', { source: halSource, files: { '../bad.c': 'int invalid;' } }), 400, /filenames/)
  checkError(await post('/api/build', { source, files: {} }), 400, /Choose either STM32 HAL or lab.h/)
  checkError(await post('/api/build', { source: '#include "lab.h"\nint main(void) { error; }' }), 400, /main.c:\d+:\d+: error:/)
  checkError(await api.dispatch('/api/cube/import?kind=unknown', 'POST', rawImage), 400, /Import a project/)
  checkError(await api.dispatch('/api/cube/export', 'POST', Uint8Array.of(1,2,3)), 400, /Missing project data/)
  checkError(await api.dispatch('/api/cube/export', 'POST', Uint8Array.of(5,0,0,0)), 400, /Invalid project size/)
  checkError(await get('/api/unknown'), 404, /Unknown simulator request/)
})

test('invalid simulator steps and inputs cannot mutate a board', async () => {
  const built = checkJSON(await post('/api/build', { source }))
  for (const ms of [-2, 501, 1.5, '10']) checkError(await tick(built.id, ms), 400, /Invalid simulator step/)
  for (const inputs of [null, [], { adc: 4096 }, { adc3: -1 }, { distance: -1 }, { mcp3008: 1024 },
    { tmp102: 'hot' }, { patches: { BAD: 20 } }, { patches: { PA0: 4096 } }, { rx: 'a'.repeat(257) },
    { breakpoints: [1.5] }, { breakpoints: Array(129).fill(1) }, { button: 'press' }]) {
    checkError(await tick(built.id, 100, inputs), 400)
  }
  assert.equal(checkJSON(await tick(built.id, 100)).serial, 'Hello, worker!\n')
  await remove(`/api/board/${built.id}`)
})

test('idle session cleanup, LRU capacity and idempotent release', async () => {
  let time = 0
  let closed = 0
  const models = []
  const runtime = {
    fromBinary() {
      const model = { closed: false, elf: new Uint8Array(), warnings: '',
        tick: () => ({}), close() { assert.equal(this.closed, false); this.closed = true; closed++ } }
      models.push(model)
      return model
    },
  }
  const local = createApi({ getRuntime: async () => runtime, clock: () => time })
  const ids = []
  for (let i = 0; i < 12; i++) {
    ++time
    ids.push(checkJSON(await post('/api/build', { image: base64(rawImage) }, local)).id)
  }
  // Refresh the first session; the second is now least recently used.
  ++time
  checkJSON(await tick(ids[0], 0, {}, local))
  ++time
  ids.push(checkJSON(await post('/api/build', { image: base64(rawImage) }, local)).id)
  assert.equal(models[0].closed, false)
  assert.equal(models[1].closed, true)
  assert.equal(closed, 1)
  checkError(await tick(ids[1], 0, {}, local), 410, /session expired/)
  assert.equal((await remove(`/api/board/${ids[1]}`, local)).status, 204)
  assert.equal(closed, 1)
  // A new build releases sessions idle for more than 30 minutes.
  time += 1800001
  const current = checkJSON(await post('/api/build', { image: base64(rawImage) }, local)).id
  assert.equal(closed, 13)
  checkError(await tick(ids[0], 0, {}, local), 410, /session expired/)
  checkJSON(await tick(current, 0, {}, local))
  await remove(`/api/board/${current}`, local)
  await remove(`/api/board/${current}`, local)
  assert.equal(closed, 14)
})
