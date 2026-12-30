# Browser firmware runtime experiment

This experiment uses the PinLab `Machine` in Pyodide. Unicorn.js supplies the ARM CPU in WebAssembly. The C program executes as Thumb machine code. JavaScript memory hooks connect the CPU to the Python peripheral state. Python calls the shared [Blood model](../../engine/blood/README.md) for peripheral operations.

## Run the runtime test

Install Node.js 22 or later. Open this directory in a terminal.

```sh
npm ci
npm test
```

The test uses the STM32 sample in `sample/bluepill.bin`. It checks actual UART output and PB0 state changes. It also checks a Thumb arithmetic operation and breakpoint changes. The test needs no PinLab server.

## Run the complete toolchain test

Install the dependencies in `experiments/browser-app` and `experiments/browser-compiler`. From the repository root, create a Python archive and run the test.

```sh
python3 experiments/browser-app/prepare-python.py /tmp/pinlab-browser-test
node experiments/browser-runtime/integration-smoke.mjs /tmp/pinlab-browser-test/engine.zip
```

The test uses WebAssembly Clang and LLD to compile C. It boots the resulting ELF with `Machine.from_elf`. It verifies output for these examples.

- Hello, STM32! serial output.
- HAL GPIO blink.
- TMP102 over I²C.
- MCP3008 over SPI.
- DMA copy in RAM.
- UART, ADC, I²C, and SPI DMA.
- SysTick interrupts.

## Results

One Node.js 22 test run on macOS ARM64 before the Blood migration gave the following results. Actual times depend on the machine and browser.

| Test | Compiler wall time | Runtime wall time |
| --- | ---: | ---: |
| Hello, STM32! | 837 ms | 275 ms |
| HAL blink | 3176 ms | 627 ms |
| TMP102 I²C | 87 ms | 584 ms |
| MCP3008 SPI | 83 ms | 625 ms |
| DMA RAM copy | 83 ms | 573 ms |
| UART DMA | 83 ms | 594 ms |
| ADC DMA | 87 ms | 604 ms |
| I²C DMA | 92 ms | 682 ms |
| SPI DMA | 100 ms | 610 ms |
| SysTick | 50 ms | 28 ms |

Each continuous test executes 1200 ms of virtual time. The first HAL build includes the HAL driver files. Subsequent builds reuse these objects.

After the Blood migration, the Node.js WASM runtime completed the same prebuilt Blink sample in approximately 446 ms. Both runs execute 1200 ms of virtual time. The WASM runtime needs no backend server.

## Runtime interface

Call `installUnicornBridge(pyodide, shimSource)` with the Python source from `unicorn_shim.py`. The function installs the Python `unicorn` module for PinLab. The return value includes `getFatalError()`. Install the Blood bridge with `installBloodBridge` before the Python engine starts. Call `machine.cpu.close()` when you release a machine.

## Limits

- Unicorn.js 2.1.4 has no public interface for explicit CPU model selection or translation block flush. This experiment uses its ARM M-class default. The breakpoint test verifies changes to an existing code block.
- The current Unicorn.js WebAssembly module can trap on invalid guest memory access. The smoke test reproduces this failure. The bridge reports the failure through `getFatalError()`. Discard the worker and create a new worker after such a failure.
- The raw binary smoke test omits the ELF parser and disassembler. The complete toolchain test supplies the actual PyELFtools and Capstone components.
- The WebAssembly CPU uses the same Unicorn core as the native engine, with some API differences. Timing remains approximate.

The browser app needs the corresponding third-party licenses and source availability. Unicorn.js uses GPL-2.0. Pyodide uses MPL-2.0. The dependency files are available from the package registry and are outside this source directory.
