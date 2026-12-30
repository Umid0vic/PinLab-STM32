<div align="center">

# PinLab · STM32

**An interactive electronics lab for the STM32F103C8 Blue Pill.**

Write C, run firmware on a virtual ARM Cortex-M3, connect sensors, and examine the circuit in your browser.

**54 projects · 26 C lessons · Live CPU emulation · Virtual breadboard**

[Quick start](#quick-start) · [Explore PinLab](#explore-pinlab) · [Learn STM32](#learn-stm32) · [Developer setup](#developer-setup) · [License](#license)

</div>

![PinLab workbench with the C editor, Blue Pill circuit and sensor controls](docs/screenshots/workbench.png)

PinLab provides an STM32 simulator, a C editor, a debugger, a virtual breadboard, and interactive courses. No physical board is necessary. For HAL projects, you can also export the firmware source for a real Blue Pill.

## Quick start

PinLab runs on macOS, Windows, and Linux. Install [Node.js](https://nodejs.org/) 22.12 or later.

1. Clone the repository or download and extract the GitHub ZIP file.

   ```sh
   git clone https://github.com/Umid0vic/PinLab-STM32.git
   cd PinLab-STM32
   ```

2. Install the dependencies and start PinLab.

   ```sh
   npm ci
   npm start -- --open
   ```

3. Open **[http://127.0.0.1:3000](http://127.0.0.1:3000)** if the browser does not open automatically.

The first start creates the static build. Later starts reuse it. Press Ctrl+C in the terminal to stop the local server.

| Action | Command |
| --- | --- |
| Start | `npm start` |
| Start after a source change | `npm start -- --build --open` |
| Use a different local port | `npm start -- --port 3081` |
| Frontend development | `npm run dev` |

The local server supplies static files. The browser compiles and executes all firmware on your device. After the first build, PinLab can start offline.

## Explore PinLab

### Firmware workbench

- **Code editor.** Write single-file C programs or build STM32 HAL projects. Press **Run** or Ctrl+Enter (Cmd+Enter on macOS) to compile the source.
- **Debugger.** Select an executable line to add a breakpoint. Select **Step** to execute one Thumb instruction. Open **Registers** to examine the CPU and peripheral registers.
- **Live circuit.** Change sensor values, examine board pins, connect devices, and monitor digital or analog signals.
- **Bus trace.** Examine I²C read and write operations, SPI bytes, and DMA transfers.
- **Serial monitor and plotter.** Send and receive UART data. Examine the last ten seconds of input and PB0 data. Use the PB0 inspector for PWM frequency and duty.
- **Project workspace.** Import and export C files, examine the simulator ELF file, or restore an example. The browser stores code, breakpoints, sensor settings, circuit layout, and course progress for each project.
- **Appearance.** Select a light, dark, or system theme. Adjust the editor font size. On a phone, use **Simulator** and **Code & monitor**.

### Virtual breadboard

![Virtual breadboard with the Blue Pill, resistor, LED and jumper wires](docs/screenshots/breadboard.png)

Build a circuit from a 420-hole breadboard, components, and jumper wires. Use **Probe** to measure voltages. Use **Circuit tools** to import or export a circuit, adjust component positions, and examine wiring warnings.

Open **My breadboard** from the project menu to create a circuit. Select **Examples** for five experiments with C programs.

The [breadboard guide](BREADBOARD.md) explains the controls, connections, measurements, and example circuits.

### Interactive C course

![PinLab C course with lesson instructions and interactive code](docs/screenshots/course.png)

Start with an explanation and a small program. Change the code, execute it, and examine the result. Each C lesson includes a second program with an error to debug. The course also includes 26 flashcards and ten illustrated walkthroughs.

Open **Learn C** or **Lessons → C basics → Hello, STM32!** to start.

### CubeMX, CubeIDE, and physical hardware

PinLab can import CubeMX `.ioc` configurations, CubeIDE project ZIP files, and ELF, HEX, or BIN firmware files.

- Open **Cube tools** to import a project or examine its pin configuration.
- Open the example project to try a multi-file HAL build.
- Select **Export project** to get a GNU Make project for a real Blue Pill.
- Select **Cube tools → Flash → Download flash kit** for a firmware image, checksum, and ST-LINK programming script.

Read the [Cube tools guide](CUBE.md) and [hardware guide](engine/hal/README.md) before you connect a physical board.

## Learn STM32

| Track | Projects | Guide |
| --- | ---: | --- |
| C basics | 26 | [C from the beginning](C-COURSE.md) |
| Fundamentals | 14 | [Guided STM32 experiments](LEARNING.md) |
| STM32 HAL | 9 | [HAL, serial buses and DMA](engine/BUSES.md) |
| Breadboard | 5 | [Circuit experiments](BREADBOARD.md) |

The repository includes `examples/` and an offline [C workbook](PinLab-C-Workbook.html).

### Your first HAL experiment

1. Select **Lessons → STM32 HAL → Read a TMP102 over I²C**.
2. Select **Run**.
3. Set **Temperature** to 22.5 °C.
4. Open **Bus trace**.
5. Find the read operation from address `0x48`.
6. Set **Temperature** to 30 °C.
7. Make sure that the red LED comes on and the data changes from `16 80` to `1E 00`.

For more experiments, use the [STM32 lesson guide](LEARNING.md) and its [manual wiring exercises](LEARNING.md#practice-manual-wiring).

### Supported sensors and outputs

| Device | Automatic pins | Model |
| --- | --- | --- |
| Photoresistor | PA0 or PA3 | Linearized divider, 0 to 100% |
| TMP36 | PA0 or PA3 | −40 to 125 °C, 10 mV per °C plus 500 mV |
| Potentiometer | PA0 or PA3 | 0 to 3.3 V, 12-bit ADC |
| Momentary push button | PA1 | Press and hold for HIGH |
| PIR motion sensor | PA2 | Idle or motion detected |
| TMP102 | PB6 SCL, PB7 SDA | I²C1 address 0x48, −40 to 125 °C in 0.0625 °C steps |
| MCP3008 | PA4 CS, PA5 SCK, PA6 MISO, PA7 MOSI | SPI1, single-ended channel 0, 10-bit |
| HC-SR04 | PB6, PB7 | Trigger and level-shifted echo, 2 to 400 cm |
| External red LED | PB0 | Active high, 330 Ω, TIM3 channel 3 PWM |
| Onboard green LED | PC13 | Active low |
| Serial terminal | PA9, PA10 | USART1 TX and RX |

The circuit can have two analog sensors at the same time. The TMP102 and HC-SR04 use the same two pins. A circuit can contain a maximum of six sensors.

In **Auto** mode, PinLab connects the sensors to their default pins. In **Manual** mode, you can add or remove wires. The wiring panel identifies open or incompatible connections and connection conflicts. See the [wiring exercises](LEARNING.md#practice-manual-wiring) for more information.

## Browser and Blood simulation

PinLab uses a JavaScript web worker for the firmware compiler, CPU, debugger, and project tools. The [Blood model](engine/blood/README.md) supplies peripheral calculations and the numerical breadboard solver. The production static build needs no Python runtime, Docker, or backend service.

### Architecture

```mermaid
flowchart LR
    A["React + CodeMirror<br/>Workbench"] <-->|Local messages| B["JavaScript worker<br/>CPU controller and debugger"]
    B --> C["WebAssembly Clang + LLD<br/>ARM firmware"]
    B <--> D["WebAssembly Unicorn<br/>Cortex-M3 emulator"]
    B --> E["WebAssembly Capstone<br/>Disassembler"]
    B <--> F["Blood WebAssembly<br/>STM32 peripherals"]
    A --> F
    B --> G["JavaScript<br/>Cube and firmware tools"]
```

### Performance

Chromium on the same development Mac tested the same ARM sample for 1200 ms of virtual time. Each table entry shows the median of five fresh browser contexts. Startup includes the time to load the firmware and initialize the simulator. The source startup test uses three fresh contexts and includes the initial HAL compile.

| Test | Previous Pyodide build | JavaScript + Blood | Improvement |
| --- | ---: | ---: | ---: |
| Static build size | 44.93 MiB | 32.77 MiB | 27% smaller |
| Prebuilt firmware startup | 1252.7 ms | 66.4 ms | 18.9× faster |
| 1200 ms firmware run | 416.0 ms | 298.5 ms | 1.4× faster |
| Cold HAL source compile and startup | 4651.7 ms | 3310.5 ms | 1.41× faster |

Results depend on the machine, browser, firmware, and network. See the [runtime guide](experiments/browser-runtime/README.md) for reproduction steps and verification results.

## Developer setup

Install Node.js 22.12 or later and npm. One command installs the workspace dependencies.

```sh
npm ci
npm run dev
```

Open the URL Vite shows (usually http://127.0.0.1:5173). Vite updates the web interface when you change its source. Restart the development server after changes to the simulator or compiler modules.

To create a production static build, run:

```sh
npm run build
npm start
```

The production files are in `web/dist-browser/`. See the [static build guide](experiments/browser-app/README.md) for Cloudflare deployment details.

### Project structure

| Path | Function |
| --- | --- |
| [`web/src/`](web/src/) | React workbench, breadboard, and UI controls |
| [`engine/js/`](engine/js/) | CPU controller, firmware parser, peripherals, and project tools |
| [`engine/blood/`](engine/blood/) | Blood source and the shared WebAssembly model |
| [`engine/hal/`](engine/hal/) | STM32 HAL, CMSIS, and physical board export |
| [`experiments/browser-compiler/`](experiments/browser-compiler/) | Clang and LLD build assets and compiler tests |
| [`examples/`](examples/) | Firmware examples |
| [`tests/`](tests/) | Integration tests, browser tests, and performance benchmark |
| [`sample/`](sample/) | Example STM32 project files |

### Tests

Run the engine, curriculum, and frontend tests from the repository root.

```sh
npm test
npm run test:compiler
```

For browser tests, install Chromium once and start the built application in a separate terminal.

```sh
npx playwright install chromium
npm run test:browser
```

Use the `PINLAB_URL` environment variable to select a different local server. Run `npm run benchmark` to measure the simulator in Chromium.

**Optional firmware test.** Install GNU Make, `arm-none-eabi-gcc`, and its binutils. Run `npm run test:gcc` to compile the exported projects and execute their ELF files in PinLab.

## Simulation reference

| Item | Specification |
| --- | --- |
| Target MCU | STM32F103C8 Blue Pill |
| CPU | ARM Cortex-M3 (Thumb and Thumb-2) |
| Reset clock | 8 MHz HSI |
| Flash | 64 KiB |
| SRAM | 20 KiB |
| Compiler and linker | WebAssembly Clang and LLD |
| Emulator | Unicorn |
| Peripherals | GPIO, ADC1, USART1, TIM3 PWM, SysTick, I²C1, SPI1, DMA1 |
| STM32 HAL | STM32F1 HAL v1.1.10 and CMSIS |

PinLab compiles freestanding GNU C11 applications and executes the ARM instructions. It supports direct access to the modeled registers and inline ARM assembly. The first HAL build can take several seconds.

The HAL simulator and the exported project use the same application source, startup, linker script, and drivers. The simulator uses Clang. The board build uses Arm GCC. PinLab uses the included startup code, CMSIS, and HAL for CubeIDE source builds.

The Fundamentals, C basics, and Breadboard projects use [lab.h](engine/lab.h) and [simulator-specific timing functions](engine/startup.c). Use the HAL projects for firmware that can transfer to the physical board.

The clock model includes the HSI, HSE, PLL, and common bus dividers. Timing is approximate. Interrupts execute without nesting or priority arbitration. Other STM32 peripherals, USB, RTOS support, and arbitrary I²C or SPI devices are outside the simulation scope.

The sensor wiring modes use a logical model. The breadboard estimates electrical behavior, LED current, and capacitor charge. Hardware damage is outside the simulation scope.

See the [engine reference](engine/README.md), [serial bus and DMA guide](engine/BUSES.md), and [HAL source information](engine/hal/SOURCES.md).

## Privacy and hardware access

PinLab keeps the source, firmware, circuit layout, and progress on your device. The browser downloads static files. It executes the C compiler and ARM emulator in a local web worker. Cube tools process the imported project or firmware in that worker.

The compiler uses a virtual filesystem. Project imports have file and size limits. Use firmware and projects from sources that you trust.

Before you connect real hardware, disconnect the power. Use a series resistor with an LED. Pull I²C lines up to 3.3 V. Use a 3.3 V level-shift circuit for the HC-SR04 echo. Consult the [wiring instructions](engine/hal/README.md) and [flash instructions](engine/hal/FLASHING.md).

## License

PinLab is source-available under the [PinLab STM32 license](LICENSE). All rights reserved.

The license permits personal, non-commercial study, local evaluation, and private modifications. Commercial use, sale, and redistribution require prior written permission, subject to the rights in GitHub's Terms of Service and applicable law.

GitHub permits public repository forks under its Terms of Service. A fork gives no additional rights for commercial use. Third-party components retain their own licenses. See [HAL source information](engine/hal/SOURCES.md).

## Further reading

- [C, byte by byte](https://umid0vic.github.io/c-lang/) by umid0vic. The C lessons link to chapters in this course. PinLab includes its own examples, debugging exercises, and flashcards.
- [STM32CubeIDE](https://www.st.com/en/development-tools/stm32cubeide.html) and [STM32CubeMX](https://www.st.com/en/development-tools/stm32cubemx.html)
- [STM32F103C8 product page and datasheets](https://www.st.com/en/microcontrollers-microprocessors/stm32f103c8.html)
- [ST RM0008 reference manual](https://www.st.com/resource/en/reference_manual/cd00171190.pdf)
- [STM32-base Blue Pill pinout and board variants](https://stm32-base.org/boards/STM32F103C8T6-Blue-Pill.html)
- [Arm Cortex-M3 documentation](https://developer.arm.com/Processors/Cortex-M3)
