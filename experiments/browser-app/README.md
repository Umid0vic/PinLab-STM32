# PinLab static browser build

PinLab compiles C, executes ARM firmware, and models STM32 sensors and buses on the local device. It uses a dedicated JavaScript web worker and a shared Blood WebAssembly model.

## Run locally

Install Node.js 22.12 or later. Open the repository root in a terminal.

```sh
npm ci
npm start -- --open
```

Open <http://127.0.0.1:3000/>. The first start creates the static build. Press Ctrl+C to stop the server. Open <http://127.0.0.1:3000/blood/> to run the GPIO benchmark.

## Architecture

```mermaid
flowchart TD
  UI[React workbench] -->|Local worker message| W[JavaScript web worker]
  W --> C[WebAssembly Clang and LLD]
  C --> E[ARM ELF]
  E --> M[JavaScript Machine and peripheral state]
  M <--> U[WebAssembly Unicorn CPU]
  M <--> B[Blood WebAssembly peripheral models]
  M --> D[WebAssembly Capstone disassembler]
  UI -->|Circuit matrices| B
  W --> P[JavaScript project and firmware tools]
  M -->|Local state and downloadable files| W
  W --> UI
```

Project files and firmware stay in the browser. The browser sends no simulator API requests to the static server. The first HAL build can take several seconds. The browser can reuse compiled HAL objects for later builds.

## Verify in Chromium

Install Chromium and start the static build. From the repository root, run:

```sh
npx playwright install chromium
npm run test:browser
```

The suite covers workbench operations, course lessons, manual wiring, breadboard, debugger, Cube projects and firmware, appearance, and mobile controls. The smoke test checks that all requests remain static GET requests. It also checks that the browser requests no Python runtime assets.

See the [compiler](../browser-compiler/README.md), [runtime](../browser-runtime/README.md), and [Blood benchmark](../blood/README.md) for test results and measurement steps.

## Cloudflare deployment

Run `npm run build` at the repository root. The static files are in `web/dist-browser`. The complete build occupies approximately 33 MiB. The largest file is the compressed LLVM compiler at approximately 22.2 MB. Each file fits the [Cloudflare Workers static asset limit](https://developers.cloudflare.com/workers/platform/limits/). See [Cloudflare static asset billing](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/).

The runtime uses Unicorn.js under GPL-2.0. Public distribution of its binary requires compliance with that license. The other compiler and runtime packages retain their upstream license terms. The private preview is available for personal evaluation.

### Private Worker preview

The optional [private preview Worker](private-preview-worker.mjs) supplies a sign-in form and checks a signed session cookie before it serves each asset. Direct HTTP Basic credentials also work. The Worker supplies static files and authentication. All simulation and compilation stay in the browser.

Configure the static asset directory as `web/dist-browser`, bind it as `ASSETS`, and set `run_worker_first` to `true`. Disable the `workers.dev` and preview URLs. Set `PINLAB_PREVIEW_DIGEST` as a Worker secret. Its value is the lowercase SHA-256 digest of the complete `Authorization` header (`Basic ` followed by the base64 encoding of `username:password`). Use a long random password. Store credentials in a private local file.

Deploy the Worker without routes first. Add the custom domain only after the secret exists. Check that unauthenticated access to the root shows only the sign-in form. Check that unauthenticated requests to the compiler and emulator assets return HTTP 401. Check that an authenticated session can load the application. Authentication invokes the Worker for static asset requests and uses the account's existing request quota.
