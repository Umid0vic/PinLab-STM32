import { createCompiler } from './compiler.mjs'

async function decompress(path) {
  const response = await fetch(new URL(path, import.meta.url))
  if (!response.ok) throw Error(`Unable to load compiler asset ${path} (${response.status}).`)
  const stream = response.body.pipeThrough(new DecompressionStream('gzip'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

/** Load PinLab sources and the compiler with no server API. Browser only. */
export async function loadCompiler() {
  const support = JSON.parse(new TextDecoder().decode(await decompress('support.json.gz')))
  const hasRuntime = Object.hasOwn(support, 'compiler_rt.o')
  if (hasRuntime) support['compiler_rt.o'] = await decompress('compiler_rt.o.gz')
  return createCompiler({ support, assetLoader: name => decompress(`${name}.gz`) })
}
