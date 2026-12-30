# Blood GPIO benchmark

The benchmark uses the [production Blood model](../../engine/blood/README.md). There is one compiled model file in `engine/blood/peripherals.wasm`.

The benchmark compares GPIO pin resolution and BSRR/BRR functions with an independent JavaScript reference. It checks 8,192 randomized cases and 100,000 batch outputs before it measures performance.

## Run the benchmark

For the browser, follow the [browser build instructions](../browser-app/README.md). Open the `/blood/` page of the local build and select **Run benchmark**.

For Node.js, run this command from the repository root.

```sh
node experiments/blood/bench.mjs
```

The CLI checks the production JavaScript adapter. To save the cases and run the benchmark with the saved data, use these commands.

```sh
node experiments/blood/adapter-cases.mjs > /tmp/pinlab-gpio-cases.json
node experiments/blood/bench.mjs /tmp/pinlab-gpio-cases.json
```

The benchmark runs five initial runs and nine measured runs. Each measured run processes 100,000 snapshots. The batch with copies includes the cost to transfer input and output buffers. Results depend on the machine and browser. This benchmark measures GPIO pin resolution. For complete simulator performance, see the [runtime benchmark](../browser-runtime/README.md).
