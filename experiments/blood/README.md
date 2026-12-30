# Blood GPIO benchmark

The benchmark uses the [production Blood model](../../engine/blood/README.md), which PinLab now shares across the native and browser simulators. There is one compiled model file in `engine/blood/peripherals.wasm`.

The benchmark compares the GPIO pin-resolution and BSRR/BRR functions with a JavaScript reference. It checks 8,192 randomized cases and 100,000 batch outputs before it measures performance.

## Run the benchmark

For the browser, follow the [browser build instructions](../browser-app/README.md). Open the `/blood/` page of the static build and select **Run benchmark**.

For Node.js, run this command from the repository root.

```sh
node experiments/blood/bench.mjs
```

You can also compare cases from the production Python adapter with the JavaScript reference and the standalone WebAssembly functions.

```sh
docker compose build
docker compose run --rm --no-deps -T simulator python - < experiments/blood/adapter_cases.py > /tmp/pinlab-gpio-cases.json
node experiments/blood/bench.mjs /tmp/pinlab-gpio-cases.json
```

The benchmark runs five initial runs and nine measured runs. The table shows median times. Each measured run processes 100,000 snapshots. The batch with copies includes the cost to transfer input and output buffers. Results depend on the machine and browser. This benchmark measures GPIO pin resolution only. It does not measure ARM instruction execution or the complete simulator.
