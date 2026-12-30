# Blood GPIO WebAssembly experiment

This experiment ports a small part of PinLab's GPIO model to Blood 0.0.22. The WebAssembly module runs without host imports. The model calculates the pin levels from the GPIO register values and implements BSRR and BRR register operations.

The full PinLab GPIO model also applies USART, I²C, PWM and ultrasonic signal effects. The experiment leaves those effects in the Python engine. It does not execute ARM instructions or compile C firmware.

## Run the experiment

The repository includes the verified `gpio.wasm` module. To run it immediately, serve this directory with `python3 -m http.server 8766 --bind 127.0.0.1`.

To build the module, install [Blood 0.0.22](https://github.com/anomalyco/blood/releases/tag/v0.0.22), LLVM's `wasm-ld` version 23, and Node.js 22 or later. Run these commands from `experiments/blood`.

```sh
blood test
blood check
blood lint
blood build pinlab_gpio --target wasm32-unknown-unknown --emit cdylib --dev --opt 3 -o gpio.wasm
python3 -m http.server 8766 --bind 127.0.0.1
```

Open <http://127.0.0.1:8766/> and select **Run benchmark**. The page calculates 8,192 GPIO cases with a JavaScript reference model. It compares all their outputs with the WebAssembly module. It also checks 100,000 GPIO snapshots in a single batch.

### Compatibility with an older linker

The test machine has LLVM 15 `wasm-ld`. That linker exports memory by default but rejects the newer `--export-memory` flag. For the `--dev` build only, the `legacy-wasm-ld` script removes that flag. Set the location of your LLVM 15 executable and use the script as follows.

```sh
PINLAB_LEGACY_WASM_LD=/path/to/wasm-ld \
BLOOD_WASM_LD="$PWD/legacy-wasm-ld" \
blood build pinlab_gpio --target wasm32-unknown-unknown --emit cdylib --dev --opt 3 -o gpio.wasm
```

The `--dev --opt 3` build passed with LLVM 15. Release mode uses LLVM ThinLTO. LLVM 15 cannot read its newer bitcode. Use LLVM 23 for further release-build tests.

## Verify against the original Python engine

Run these commands from the PinLab repository root. Start the Docker Compose service first.

```sh
docker compose up -d --build
docker compose exec -T simulator python - < experiments/blood/oracle.py > /tmp/pinlab-gpio-oracle.json
node experiments/blood/bench.mjs /tmp/pinlab-gpio-oracle.json
```

On Linux, if the Python dependencies for PinLab are installed, you can also generate the cases with `python -m experiments.blood.oracle`.

The `oracle.py` script uses the production `Peripherals` class to calculate 8,192 deterministic random test cases. The benchmark compares the JS and WebAssembly results with the Python output. It includes the pin levels, BSRR and BRR operations. The benchmark also checks all outputs for the 100,000-record batch and checks that a batch with an invalid size fails.

## Results

Blood 0.0.22, `--dev --opt 3`, ARM64 macOS and Node.js 22.23.4. One local run gave these median times per 100,000 snapshots.

| Implementation | Time | Speed relative to JS |
| --- | ---: | ---: |
| JavaScript scalar | 9.40 ms | 1.00× |
| Blood WebAssembly scalar | 7.27 ms | 1.29× |
| Blood WebAssembly batch | 5.37 ms | 1.75× |
| Blood WebAssembly batch with copies | 5.35 ms | 1.76× |

A separate Chromium run of the browser page gave 9.30 ms for JavaScript, 6.80 ms for the Blood scalar calls, and 5.40 ms for the Blood batch with copies. This corresponds to 1.37× and 1.72× the JS speed for the two Blood cases.

Each benchmark executes five initial runs and nine measured runs. The benchmark changes the test order between runs. The table shows median times, which exclude WebAssembly startup and buffer allocation. The module occupies 4,457 bytes. The browser test requires only static files.

These times are specific to GPIO pin resolution and the test machine. They do not measure Arm instruction execution, the full simulator, or firmware compilation. Blood is pre-alpha and its compiler interface can change. The small module shows that Blood can execute this peripheral model inside a browser without a server.

## Third-party license

The WebAssembly module contains parts of Blood's runtime, which uses the MIT License. See [BLOOD-LICENSE.txt](BLOOD-LICENSE.txt).
