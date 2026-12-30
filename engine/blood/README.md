# Blood peripheral and circuit model

PinLab uses one import-free WebAssembly module for its production peripheral and numerical circuit models. Blood 0.0.22 is the pinned compiler. The compiled `peripherals.wasm` file is in the repository so regular browser builds do not need a Blood compiler.

## Model structure

| Source | Functions |
| --- | --- |
| `src/gpio.blood` | GPIO pin resolution, BSRR and BRR register operations, batch benchmark |
| `src/gpio_clock.blood` | GPIO port and driver states, ADC sequence and control, clocks, PWM, SysTick, UART status, NVIC requests |
| `src/serial.blood` | I²C/TMP102 and SPI/MCP3008 register transitions and device replies |
| `src/dma.blood` | DMA channel control, readiness, transfer widths, memory range checks, completion and interrupt flags |
| `src/circuit.blood` | Breadboard matrix factorization, voltage solve, diode convergence, capacitor substeps |

JavaScript retains the register bank, peripheral queues and log messages, CPU memory access, and event schedule. The [peripherals adapter](../js/peripherals.mjs) calls the model directly through WebAssembly. The breadboard uses JavaScript to build circuit topology and Blood to calculate voltages.

The simulator caches selected register reads. The GPIO cache changes when virtual-time signals or relevant registers change. This reduces WebAssembly calls during repeated firmware polls.

## Rebuild the model

Install Blood 0.0.22, Node.js 22 or later, and a compatible LLVM `wasm-ld` (version 23 recommended). Run this command from the repository root.

```sh
engine/blood/build.sh
```

The script runs the Blood compiler checks, tests, and lint before it builds the WebAssembly module. It also checks that the module has no imports. The build uses `--dev --opt 3` without ThinLTO. Blood 0.0.22 is pre-alpha.

An older LLVM 15 linker can use the supplied compatibility wrapper for that build mode. Set its executable path before you run the same build command.

```sh
PINLAB_LEGACY_WASM_LD=/path/to/wasm-ld \
BLOOD_WASM_LD="$PWD/engine/blood/legacy-wasm-ld" \
engine/blood/build.sh
```

## Verify the model

The Blood package contains 20 tests. The JavaScript engine suite tests the production adapter, including unsigned values, time arguments, GPIO cache, DMA and serial buses. Frontend tests use the Blood circuit solver.

```sh
npm test
node experiments/blood/bench.mjs
```

The migration matched 69,632 GPIO, timers, ADC, clock and interrupt cases, 32,000 serial-bus operations, 20,000 DMA cases, and 2,400 randomized circuit frames against the previous model. The JavaScript port matched 59,952 peripheral operations and 18,058 observations against the previous Python adapter. All 92 complete firmware frames from the 23 numbered examples also matched the previous browser simulator. See the [browser runtime tests](../../experiments/browser-runtime/README.md) for the combined toolchain and browser checks.

The [Blood license](BLOOD-LICENSE.txt) applies to the portions of the Blood runtime in this module.
