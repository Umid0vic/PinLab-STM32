import createUnicorn from '@alexaltea/unicorn-js/arm'

// Unicorn.js supplies the same ARM emulation core that the Python service uses.
// This adapter uses memory hooks because its public JS API has no mmio_map.
export async function installUnicornBridge(pyodide, shimSource) {
  const uc = await createUnicorn()
  let fatalError = null
  const constants = Object.fromEntries(Object.entries(uc).filter(([name, value]) =>
    typeof value === 'number' && /^(ARCH_|MODE_|PROT_|HOOK_|ARM_REG_)/.test(name)))

  function invoke(callback) {
    try {
      return callback()
    } catch (error) {
      // A trap can leave Unicorn.js's Emscripten module unusable, even for
      // the next CPU. The worker must discard the whole runtime in that case.
      if (error instanceof WebAssembly.RuntimeError) fatalError = error.message
      throw error instanceof Error ? error : new Error(String(error))
    }
  }

  pyodide.registerJsModule('pinlab_unicorn_js', {
    constants,
    createCpu(arch, mode) {
      if (fatalError) throw new Error('Unicorn runtime must restart: ' + fatalError)
      const cpu = invoke(() => new uc.Unicorn(arch, mode))
      const contexts = new Set()
      return {
        reg_read: register => invoke(() => cpu.reg_read_i32(register) >>> 0),
        reg_write: (register, value) => invoke(() => cpu.reg_write_i32(register, value | 0)),
        mem_map: (address, size, permissions) => invoke(() => cpu.mem_map(address, size, permissions)),
        mem_read: (address, size) => invoke(() => cpu.mem_read(address, size)),
        mem_write: (address, bytes) => invoke(() => cpu.mem_write(address, bytes)),
        emu_start: (begin, end, timeout, count) => invoke(() => cpu.emu_start(begin, end, timeout, count)),
        emu_stop: () => invoke(() => cpu.emu_stop()),
        context_save() {
          return invoke(() => {
            const context = cpu.context_alloc()
            contexts.add(context)
            cpu.context_save(context)
            return context
          })
        },
        context_restore(context) {
          invoke(() => {
            cpu.context_restore(context)
            cpu.context_free(context)
            contexts.delete(context)
          })
        },
        hook_add(type, callback, begin, end) {
          let runHook
          if (type === uc.HOOK_INTR) runHook = (_, number) => callback(number)
          else if (type === uc.HOOK_CODE) runHook = (_, address, size) => callback(Number(address), size)
          else runHook = (_, event, address, size, value) => callback(event, Number(address), size, value)
          return invoke(() => cpu.hook_add(type, runHook, undefined, begin, end))
        },
        hook_del: hook => { if (!fatalError) invoke(() => cpu.hook_del(hook)) },
        close() {
          // After a fatal trap even native cleanup functions can trap. The
          // worker discards the module, so only clean up live instances here.
          if (fatalError) return
          invoke(() => {
            for (const context of contexts) cpu.context_free(context)
            contexts.clear()
            cpu.close()
          })
        },
      }
    },
  })
  if (typeof shimSource !== 'string') throw new TypeError('Expected the unicorn_shim.py source text')
  pyodide.runPython(shimSource)
  return { getFatalError: () => fatalError }
}
