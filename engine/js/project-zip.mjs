import { Inflate, zipSync } from 'fflate'

export const MAX_UPLOAD = 16 * 1024 * 1024
const MAX_EXPANDED = 64 * 1024 * 1024
const MAX_MEMBERS = 4096
const MAX_METADATA = 2 * 1024 * 1024
const encoder = new TextEncoder()
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
const cp437 = 'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■ '
const windowsDevice = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/i
const buildDirs = new Set(['.metadata', '.git', '.svn', '__macosx', '.cache', 'debug', 'release',
  'build', 'cmakefiles', '.pio'])
const artifacts = new Set(['.o', '.d', '.su', '.elf', '.map', '.lst', '.hex', '.bin', '.srec', '.cyclo'])

export function asBytes(data) {
  return typeof data === 'string' ? encoder.encode(data) : data
}

const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0)
  return value
})

function crc32(data) {
  let crc = 0xffffffff
  for (const byte of data) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255]
  return (crc ^ 0xffffffff) >>> 0
}

function decodeName(bytes, flags) {
  if (flags & 0x800) return decoder.decode(bytes)
  return Array.from(bytes, byte => byte < 128 ? String.fromCharCode(byte) : cp437[byte - 128]).join('')
}

// Use a case-insensitive form for path collision checks, even on a case-sensitive host.
function pathKey(name) {
  return Array.from(name.replace(/\/$/, '').normalize('NFC'), character =>
    character === 'ı' ? character : character.toLowerCase().toUpperCase().toLowerCase()).join('')
}

function checkPath(name, attributes, flags, method) {
  const parts = name.replace(/\/$/, '').split('/')
  if (name.length > 512 || parts.length > 40 || /[\x00-\x1f\x7f\\:*?"<>|]/.test(name) ||
      parts.some(part => !part || /[. ]$/.test(part) || windowsDevice.test(part))) {
    throw Error('Unsafe ZIP path. Use relative project paths without traversal or drive names.')
  }
  const mode = attributes >>> 16 & 0xf000
  if (![0, 0x8000, 0x4000].includes(mode) || (mode === 0x4000 && !name.endsWith('/'))) {
    throw Error('ZIP links and special files are unsupported.')
  }
  if (flags & 1 || ![0, 8].includes(method)) {
    throw Error('Use an unencrypted ZIP with store or deflate compression.')
  }
  return pathKey(name)
}

function artifact(name) {
  const parts = name.toLowerCase().split('/')
  const base = parts.pop()
  const dot = base.lastIndexOf('.')
  return parts.some(part => buildDirs.has(part) || part.startsWith('cmake-build-')) ||
    (dot > 0 && artifacts.has(base.slice(dot))) || base === '.ds_store'
}

function directory(bytes, view) {
  let end = bytes.length - 22
  const first = Math.max(0, bytes.length - 65557)
  while (end >= first && view.getUint32(end, true) !== 0x06054b50) end--
  if (end < first) throw Error('Incomplete project ZIP.')
  const count = view.getUint16(end + 10, true)
  const size = view.getUint32(end + 12, true), offset = view.getUint32(end + 16, true)
  if (view.getUint16(end + 4, true) || view.getUint16(end + 6, true) ||
      view.getUint16(end + 8, true) !== count || offset + size !== end ||
      end + 22 + view.getUint16(end + 20, true) !== bytes.length) {
    throw Error('Use a single ordinary project ZIP.')
  }
  if (count > MAX_MEMBERS || size > MAX_METADATA) throw Error('Too many files or too much metadata in the ZIP.')
  return { count, offset, end }
}

function members(bytes, view, central) {
  const entries = []
  const seen = new Set(), parents = new Set()
  let expanded = 0, pos = central.offset
  for (let index = 0; index < central.count; index++) {
    if (pos + 46 > central.end || view.getUint32(pos, true) !== 0x02014b50) throw Error('Damaged project ZIP.')
    const flags = view.getUint16(pos + 8, true), method = view.getUint16(pos + 10, true)
    const checksum = view.getUint32(pos + 16, true), compressed = view.getUint32(pos + 20, true)
    const size = view.getUint32(pos + 24, true), nameLength = view.getUint16(pos + 28, true)
    const extraLength = view.getUint16(pos + 30, true), commentLength = view.getUint16(pos + 32, true)
    const attributes = view.getUint32(pos + 38, true), offset = view.getUint32(pos + 42, true)
    const next = pos + 46 + nameLength + extraLength + commentLength
    if (next > central.end || view.getUint16(pos + 34, true)) throw Error('Damaged project ZIP.')
    const name = decodeName(bytes.subarray(pos + 46, pos + 46 + nameLength), flags)
    const key = checkPath(name, attributes, flags, method), isDir = name.endsWith('/')
    if (seen.has(key) || (parents.has(key) && !isDir)) throw Error('Duplicate or conflicting paths in the ZIP.')
    seen.add(key)
    const parts = key.split('/')
    for (let i = 1; i < parts.length; i++) parents.add(parts.slice(0, i).join('/'))
    expanded += size
    if (expanded > MAX_EXPANDED) throw Error('The ZIP must expand to at most 64 MiB.')
    if (offset + 30 > central.offset || view.getUint32(offset, true) !== 0x04034b50) throw Error('Damaged project ZIP.')
    const localNameLength = view.getUint16(offset + 26, true)
    const start = offset + 30 + localNameLength + view.getUint16(offset + 28, true)
    if (start + compressed > central.offset || flags !== view.getUint16(offset + 6, true) ||
        method !== view.getUint16(offset + 8, true) ||
        name !== decodeName(bytes.subarray(offset + 30, offset + 30 + localNameLength), flags)) {
      throw Error('Damaged or unsupported project ZIP.')
    }
    entries.push({ name, key, method, checksum, size, offset, start, compressed, isDir })
    pos = next
  }
  if (pos !== central.end) throw Error('Damaged project ZIP.')
  if (entries.some(item => !item.isDir && parents.has(item.key))) throw Error('Conflicting file and directory names in the ZIP.')
  let boundary = 0
  for (const member of [...entries].sort((a, b) => a.offset - b.offset)) {
    if (member.offset < boundary) throw Error('Overlapping ZIP members.')
    boundary = member.start + member.compressed
  }
  return entries
}

function extract(bytes, entry) {
  const compressed = bytes.subarray(entry.start, entry.start + entry.compressed)
  let output
  if (entry.method === 0) {
    if (compressed.length !== entry.size) throw Error('Truncated ZIP member.')
    output = compressed.slice()
  } else {
    // A forged central directory cannot make a decompressor allocate an
    // unbounded output. Feed small chunks and reject data past the stated size.
    output = new Uint8Array(entry.size)
    let written = 0
    const inflate = new Inflate((chunk) => {
      if (written + chunk.length > output.length) throw Error('ZIP member exceeds its stated size.')
      output.set(chunk, written)
      written += chunk.length
    })
    for (let i = 0; i < compressed.length; i += 4096) {
      inflate.push(compressed.subarray(i, i + 4096), i + 4096 >= compressed.length)
    }
    if (written !== entry.size || !compressed.length) throw Error('Truncated ZIP member.')
  }
  if (crc32(output) !== entry.checksum) throw Error('Damaged ZIP member checksum.')
  return output
}

export function checkUpload(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length > MAX_UPLOAD) {
    throw Error('Upload a .ioc or project ZIP of up to 16 MiB.')
  }
}

export function readProjectArchive(bytes) {
  checkUpload(bytes)
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const central = directory(bytes, view)
  const entries = members(bytes, view, central)
  const files = new Map()
  for (const entry of entries) {
    if (entry.isDir || artifact(entry.name)) continue
    const data = extract(bytes, entry)
    if (/\.(?:project|cproject|launch|xml)$/.test(entry.key)) {
      // Remove UTF-16 zero bytes before scanning for DTDs or entities. Never
      // interpret XML; its bytes are retained only for an export.
      const declaration = new TextDecoder('windows-1252').decode(data).replace(/\0/g, '')
      if (/<!\s*(?:DOCTYPE|ENTITY)\b/i.test(declaration)) throw Error('XML declarations for DTDs or entities are unsupported.')
    }
    files.set(entry.name, data)
  }
  return files
}

export function packProjectArchive(entries) {
  const content = Object.create(null)
  for (const [path, data] of entries) content[path] = asBytes(data)
  return zipSync(content, { level: 6 })
}
