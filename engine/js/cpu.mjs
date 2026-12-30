// A direct JavaScript adapter for the Unicorn WebAssembly ARM CPU.
export class CpuError extends Error {}

export const wordBytes = value => {
  const bytes = new Uint8Array(4)
  new DataView(bytes.buffer).setUint32(0, value, true)
  return bytes
}

export function readWord(bytes, offset = 0) {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(offset, true)
}

export function widthMask(width) {
  return width >= 4 ? 0xffffffff : 2 ** (width * 8) - 1
}

export async function createCpuRuntime(createUnicorn) {
  const uc = await createUnicorn()
  let fatalError = null

  function invoke(callback) {
    try {
      return callback()
    } catch (error) {
      // A trap can leave Unicorn's Emscripten module unusable. The caller
      // discards this worker and starts a fresh module after a fatal fault.
      if (error instanceof WebAssembly.RuntimeError) fatalError = error.message
      throw new CpuError(String(error.message || error), { cause: error })
    }
  }

  class Cpu {
    constructor() {
      if (fatalError) throw new CpuError('Unicorn runtime must restart: ' + fatalError)
      this.native = invoke(() => new uc.Unicorn(uc.ARCH_ARM, uc.MODE_THUMB | uc.MODE_MCLASS))
      this.contexts = new Set()
      this.hooks = new Set()
    }
    reg_read(register) { return invoke(() => this.native.reg_read_i32(register) >>> 0) }
    reg_write(register, value) { return invoke(() => this.native.reg_write_i32(register, value | 0)) }
    mem_map(address, size, permissions = uc.PROT_READ | uc.PROT_WRITE | uc.PROT_EXEC) {
      return invoke(() => this.native.mem_map(address, size, permissions))
    }
    mem_read(address, size) { return invoke(() => this.native.mem_read(address, size)) }
    mem_write(address, bytes) { return invoke(() => this.native.mem_write(address, bytes)) }
    emu_start(begin, end, count = 0) { return invoke(() => this.native.emu_start(begin, end, 0, count)) }
    emu_stop() { return invoke(() => this.native.emu_stop()) }
    context_save() {
      return invoke(() => {
        const context = this.native.context_alloc()
        this.contexts.add(context)
        this.native.context_save(context)
        return context
      })
    }
    context_restore(context) {
      invoke(() => {
        this.native.context_restore(context)
        this.native.context_free(context)
        this.contexts.delete(context)
      })
    }
    hook_add(type, callback, begin = 1, end = 0) {
      const handle = invoke(() => this.native.hook_add(type, callback, undefined, begin, end))
      this.hooks.add(handle)
      return handle
    }
    hook_del(handle) {
      if (!fatalError) invoke(() => this.native.hook_del(handle))
      this.hooks.delete(handle)
    }
    mmio_map(address, size, read, write) {
      // Unicorn.js exposes memory hooks but has no public MMIO interface.
      // Supply the read value immediately before the guest load takes place.
      this.mem_map(address, size, uc.PROT_READ | uc.PROT_WRITE)
      const readBuffers = new Map()
      this.hook_add(uc.HOOK_MEM_READ, (_, event, target, width) => {
        const offset = Number(target) - address
        const data = read(offset, width) >>> 0
        if (!readBuffers.has(width)) readBuffers.set(width, new Uint8Array(width))
        const bytes = readBuffers.get(width)
        for (let i = 0; i < Math.min(width, 4); i++) bytes[i] = data >>> (8 * i)
        this.mem_write(Number(target), bytes)
      }, address, address + size - 1)
      this.hook_add(uc.HOOK_MEM_WRITE, (_, event, target, width, value) => {
        write(Number(target) - address, width, Number(value) & widthMask(width))
      }, address, address + size - 1)
    }
    close() {
      if (!this.native) return
      try {
        if (!fatalError) invoke(() => {
          for (const handle of this.hooks) this.native.hook_del(handle)
          for (const context of this.contexts) this.native.context_free(context)
          this.native.close()
        })
      } finally {
        this.hooks.clear()
        this.contexts.clear()
        this.native = null
      }
    }
  }

  return { constants: uc, createCpu: () => new Cpu(), getFatalError: () => fatalError }
}
