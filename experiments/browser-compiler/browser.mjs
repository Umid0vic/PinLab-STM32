import { createCompiler } from './compiler.mjs'
import { decompress, loadSupport } from './assets.mjs'

/** Load PinLab sources and the compiler with no server API. Browser only. */
export async function loadCompiler() {
  const support = { ...await loadSupport() }
  const hasRuntime = Object.hasOwn(support, 'compiler_rt.o')
  if (hasRuntime) support['compiler_rt.o'] = await decompress('compiler_rt.o.gz')
  return createCompiler({ support, assetLoader: name => decompress(`${name}.gz`) })
}
