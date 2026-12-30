# PinLab browser experiment

PinLab has an experimental browser-only build. The same workbench compiles actual ARM C firmware, executes it, and models the STM32 sensors and buses on the local device.

## Run locally

Install Node.js 24, npm, and Python 3 with pip. Open the repository root in your terminal.

```sh
npm ci --prefix experiments/browser-compiler
npm ci --prefix experiments/browser-runtime
npm ci --prefix experiments/browser-app
npm ci --prefix web
npm run build:browser --prefix web
python3 -m http.server 3081 --bind 127.0.0.1 --directory web/dist-browser
```

Open <http://127.0.0.1:3081/>. The first run downloads approximately 45 MB of browser tools and application files. Later builds can reuse the loaded tools and compiled HAL drivers. **Browser experiment** appears in the status bar. Open <http://127.0.0.1:3081/blood/> to run the Blood GPIO benchmark in the same static build.

The Python command only serves static files. It does not compile C or execute ARM instructions. The regular Docker version remains available through the normal PinLab setup.

## Architecture

```mermaid
flowchart TD
  UI[PinLab React workbench] -->|Local worker message| W[Dedicated web worker]
  W --> C[WebAssembly Clang and LLD]
  C --> E[ARM ELF]
  E --> M[Pyodide: Python Machine and peripheral state]
  M <--> U[WebAssembly Unicorn CPU]
  M <--> B[Blood WebAssembly peripheral models]
  M --> D[WebAssembly Capstone disassembler]
  UI -->|Circuit matrices| B
  M -->|Local state and downloadable files| W
  W --> UI
```

The browser compiler uses the PinLab headers, startup code, linker scripts, HAL sources, and software arithmetic helpers. Python manages CPU events, register state, and memory access. Blood calculates peripheral behavior and circuit voltages. A web worker keeps compiler and CPU execution off the UI thread. Project files and firmware stay in the browser. The browser sends no simulation API requests to the static server.

## Experiment results

| Test | Result |
| --- | --- |
| WASM compiler | 23 numbered firmware examples, 52 C course and solution files, 5 breadboard examples, and a multi-file project |
| Reference simulator | All 23 numbered WASM-compiled examples passed a 100 ms run |
| WASM runtime | 10 selected firmware fixtures passed, including GPIO, SysTick, I²C, SPI, and UART/ADC/I²C/SPI DMA |
| Actual Chromium app | Full workbench, C course, Cube imports and exports, BIN/HEX/ELF firmware, ARM steps, and mobile layouts |
| Blood model | 20 unit tests and 124,032 differential cases across GPIO, ADC, clocks, interrupts, DMA, serial buses, and circuits |

See the [compiler](../browser-compiler/README.md), [runtime](../browser-runtime/README.md), and [Blood experiment](../blood/README.md) for reproduction steps and measured times.

The browser runtime needs more CPU time than the native emulator. The complete Blood module is approximately 29 KiB. Both builds use the same module. See the [production model](../../engine/blood/README.md) for its source files and test results.

## Verify in Chromium

Install Playwright in a Python virtual environment and install Chromium. Start the static file server described above. Run this command from the root of the repository.

```sh
python experiments/browser-app/smoke.py
```

The test exercises the actual workbench and checks for network API requests or uploads. The full browser test suite uses `PINLAB_URL` to select the server.

## Cloudflare assessment

The complete static build occupies approximately 45 MB. The largest individual file is the compressed LLVM compiler at approximately 22.2 MB. Each file fits the [Cloudflare Workers static asset limit](https://developers.cloudflare.com/workers/platform/limits/). Static assets need no Python server or Cloudflare Container. [Cloudflare static asset billing](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/).

The experiment uses Unicorn.js under GPL-2.0. A public deployment distributes the emulator to browsers and requires review of GPL obligations and the project's existing noncommercial license. Keep the experimental build private for personal evaluation. Generated dependency binaries stay out of Git. The compiler and runtime packages retain their upstream license terms.

### Private Worker preview

The optional [private preview Worker](private-preview-worker.mjs) shows a private sign-in form and checks a signed session cookie before it serves each asset. Direct HTTP Basic credentials also work. The Worker does not compile or simulate firmware. It can use the existing Cloudflare Workers plan without a Zero Trust subscription.

Configure the static asset directory as `web/dist-browser`, bind it as `ASSETS`, and set `run_worker_first` to `true`. Disable the `workers.dev` and preview URLs. Set `PINLAB_PREVIEW_DIGEST` as a Worker secret. Its value is the lowercase SHA-256 digest of the complete `Authorization` header (`Basic ` followed by the base64 encoding of `username:password`). Use a long random password. Store credentials in a private local file.

Deploy the Worker without routes first. Add the custom domain only after the secret exists. Check that unauthenticated access to the root shows only the sign-in form. Check that unauthenticated requests to the compiler and emulator assets return HTTP 401. Check that an authenticated session can load the application. Authentication invokes the Worker for static asset requests and uses the account's existing request quota. The private preview makes no simulation API calls.

The deployed browser experiment passed a live HAL sensor test and the Blood benchmark. The live test made 34 observed static requests and no simulator API requests.

The current Unicorn.js wrapper uses the M-class CPU default and has no explicit Cortex-M3 model selection. Some invalid guest memory accesses can cause a WebAssembly trap. The app creates a new worker after such a failure. Chromium passed the full workbench, C course, and Cube browser test scripts. Test more browsers, mobile devices, and fault cases before a production release.
