# JavaScript firmware runtime

PinLab uses a JavaScript controller with Unicorn.js for the ARM CPU and Capstone.js for Thumb disassembly. The controller loads ELF firmware, maps STM32 memory, controls virtual time and IRQs, and parses DWARF line tables. The [Blood WebAssembly model](../../engine/blood/README.md) supplies peripheral calculations.

## Run the runtime tests

Install Node.js 22.12 or later. Open the repository root in a terminal.

```sh
npm ci
node --test engine/js/machine.test.mjs engine/js/peripherals.test.mjs
npm test
```

The tests cover raw and compiled firmware, ARM instruction steps, source breakpoints, interrupt context, CPU faults, GPIO, clocks, buses, and DMA. The migration compared 92 complete frames across all 23 numbered firmware examples with the prior Pyodide runtime. Every field matched.

## Measure performance

Build and start PinLab. In a separate terminal, install Chromium and run the benchmark.

```sh
npx playwright install chromium
npm run benchmark
```

The benchmark starts a fresh browser context for each run. It loads the prebuilt `sample/bluepill.bin`, initializes the worker, and executes 1200 ms of virtual time. It checks serial output and both PB0 states.

Use the `PINLAB_BASELINE_URL` environment variable to compare an earlier static build. `PINLAB_URL` selects the current build. Use `PINLAB_BENCHMARK_SOURCE=examples/16-hal-uart.c` to include the first HAL compile. Both builds must serve the same firmware request interface.

### Measured results

Chromium on the development Mac gave these medians. The prebuilt firmware test used five runs. The source test used three runs.

| Test | Previous Pyodide runtime | JavaScript + Blood |
| --- | ---: | ---: |
| Prebuilt firmware startup | 1252.7 ms | 66.4 ms |
| 1200 ms virtual time, prebuilt | 416.0 ms | 298.5 ms |
| Cold HAL source compile + startup | 4651.7 ms | 3310.5 ms |
| 1200 ms virtual time, HAL source | 368.4 ms | 254.0 ms |

The two builds produced the same serial output, virtual time, and final pin states. These results depend on the machine, browser, source, and network.

## Runtime interface

Call `createMachineRuntime` in `engine/js/machine.mjs` with the Unicorn and Capstone factories, the Capstone WebAssembly URL, and the Blood instance exports. Call `runtime.fromElf(elf, warnings)` or `runtime.fromBinary(image)`. Each machine supplies `tick(ms, inputs)` and `close()`.

## Limits

- Unicorn.js 2.1.4 uses its ARM M-class default CPU model. Its public API has no explicit CPU-model selection or translation-block flush.
- Some invalid guest memory accesses can cause a WebAssembly trap. The worker reports the error and the interface creates a new worker for the next run.
- Timing is approximate. Interrupts execute without nesting or priority arbitration.

Unicorn.js uses GPL-2.0. Capstone uses BSD-3-Clause. The dependency files are available from the package registry and are outside this source directory.
