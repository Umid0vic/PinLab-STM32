import createCapstone from '@alexaltea/capstone-js'

export async function installCapstone(pyodide, wasmUrl) {
  const cs = await createCapstone({ locateFile: () => wasmUrl })
  const decoder = new cs.Capstone(cs.ARCH_ARM, cs.MODE_THUMB | cs.MODE_MCLASS)
  pyodide.registerJsModule('pinlab_disassembler', {
    decode(buffer, address) {
      const op = decoder.disasm(buffer.toJs(), BigInt(address))[0]
      return op ? JSON.stringify({ mnemonic: op.mnemonic, op_str: op.op_str }) : ''
    },
  })
  pyodide.runPython(`
import sys, types, json
from pinlab_disassembler import decode
capstone = types.ModuleType('capstone')
class Cs:
    def __init__(self, arch, mode):
        pass
    def disasm(self, data, address, count=0):
        result = decode(data, address)
        if result:
            yield types.SimpleNamespace(**json.loads(result))
capstone.Cs = Cs
capstone.CS_ARCH_ARM = 0
capstone.CS_MODE_THUMB = 16
capstone.CS_MODE_MCLASS = 32
sys.modules['capstone'] = capstone
`)
}
