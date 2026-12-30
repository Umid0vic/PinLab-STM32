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

| macOS | Windows | Linux |
| :---: | :---: | :---: |
| Docker Desktop | Docker Desktop (Linux containers) | Docker Engine + Compose |

1. Install and start [Docker Desktop](https://www.docker.com/products/docker-desktop/) or [Docker Engine with Compose](https://docs.docker.com/compose/install/).
2. Clone the repository with Git, or select **Code → Download ZIP** in GitHub and extract the ZIP file.

   ```sh
   git clone https://github.com/Umid0vic/PinLab-STM32.git
   cd PinLab-STM32
   ```

3. Open a terminal in the folder that contains `compose.yaml`.
4. Start the simulator.

   ```sh
   docker compose up -d --build
   ```

   The first build downloads the compiler, emulator, and web dependencies. It can take several minutes.

5. Open **[http://127.0.0.1:3000](http://127.0.0.1:3000)** in your browser.

Use these commands for subsequent sessions.

| Action | Command |
| --- | --- |
| Start the simulator | `docker compose up -d` |
| Stop the simulator | `docker compose stop` |
| See the server log | `docker compose logs -f simulator` |
| Rebuild after a source change | `docker compose up -d --build` |

After the first build, the simulator can start offline. The Compose service listens on the local computer only. To change the host port, edit the first `3000` in `127.0.0.1:3000:3000` in [compose.yaml](compose.yaml).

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

The experimental static build runs the C compiler and STM32 simulator in a web worker. It needs no simulator server during use. The [browser experiment guide](experiments/browser-app/README.md) gives local build steps, verification results, and remaining limits.

The [Blood model](engine/blood/README.md) powers STM32 peripheral calculations and the numerical breadboard solver. Both simulator modes use the same WebAssembly artifact. The [GPIO benchmark](experiments/blood/README.md) compares it with a JavaScript reference.

## Developer setup

The web app uses React, Vite, CodeMirror, and SVG. The backend uses Python, FastAPI, Unicorn, and the Blood WebAssembly model.

### Architecture

```mermaid
flowchart LR
    A["React + CodeMirror<br/>Browser"] <-->|HTTP API| B["FastAPI<br/>Python service"]
    B --> C["Zig + Clang + LLD<br/>ARM firmware"]
    C --> D["Unicorn<br/>Cortex-M3 emulator"]
    D <--> E["Blood WebAssembly<br/>GPIO · ADC · I²C · SPI · DMA"]
    E --> B
```

### Option 1 · Frontend development on macOS, Windows, or Linux

Install Docker with Compose, [Node.js](https://nodejs.org/) 24, and npm.

From the repository root, start the backend.

```sh
docker compose up -d --build
```

In a second terminal, start the Vite development server.

```sh
cd web
npm ci
npm run dev
```

Open the URL that Vite shows (usually `http://localhost:5173`). Vite forwards requests for `/api` to port 3000. The frontend updates when you change its source.

After a Python or Dockerfile change, use `docker compose up -d --build` to rebuild the backend.

### Option 2 · Full development on Linux or WSL2

Install Python 3.12 with `venv`, the Linux `libseccomp2` package, Node.js 24, and npm. On Windows, use Windows Subsystem for Linux 2 (WSL2) for the Python service.

From the repository root, create a Python environment and install the dependencies.

```sh
python3.12 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
```

Build the web interface.

```sh
cd web
npm ci
npm run build
cd ..
```

Start the Python service.

```sh
.venv/bin/python -m uvicorn server:app --host 127.0.0.1 --port 3000 --no-access-log
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000). Use one Uvicorn worker because the server stores board sessions in memory.

For frontend development, run `cd web && npm run dev` in a second terminal.

### Project structure

| Path | Function |
| --- | --- |
| [`web/src/`](web/src/) | React workbench, breadboard, and UI controls |
| [`server.py`](server.py) | FastAPI routes and emulator sessions |
| [`engine/`](engine/) | Native compiler, firmware loader, CPU and peripherals |
| [`engine/hal/`](engine/hal/) | STM32 HAL, CMSIS, and physical board export |
| [`examples/`](examples/) | Firmware examples |
| [`tests/`](tests/) | Integration tests and browser tests |
| [`sample/`](sample/) | Example STM32 project files |

### Tests

Run the Python tests on Linux or WSL2 from the repository root with the Python environment above.

```sh
.venv/bin/python -m unittest discover -s engine -t . -v
.venv/bin/python -m unittest discover -s tests -v
```

Run the frontend tests after `npm ci`.

```sh
cd web
npm test
npm run build
```

The Python example tests also use Node.js to read the lesson source.

**Optional firmware test.** Install GNU Make, `arm-none-eabi-gcc`, and its binutils. From the repository root, run `.venv/bin/python tests/verify_gcc.py`. This test exports each HAL project, compiles it with GCC, and runs its ELF file in the simulator.

**Optional browser tests.** Install Python Playwright and its Chromium browser.

```sh
.venv/bin/python -m pip install playwright
.venv/bin/python -m playwright install chromium
```

Start the simulator on port 3000. Run any of these scripts from the repository root.

```sh
.venv/bin/python tests/browser.py
.venv/bin/python tests/browser_course.py
.venv/bin/python tests/browser_cube.py
.venv/bin/python tests/browser_appearance.py
.venv/bin/python tests/browser_wiring.py
.venv/bin/python tests/browser_breadboard.py
```

To use a different server address, set the `PINLAB_URL` environment variable.

## Simulation reference

| Item | Specification |
| --- | --- |
| Target MCU | STM32F103C8 Blue Pill |
| CPU | ARM Cortex-M3 (Thumb and Thumb-2) |
| Reset clock | 8 MHz HSI |
| Flash | 64 KiB |
| SRAM | 20 KiB |
| Compiler and linker | Clang and LLD via Zig |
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

Use PinLab as a local service for personal study. The browser stores project data locally. When you select **Run**, the browser sends the source to the local server. Cube tools also sends the selected configuration, firmware or archive to that server.

The compiler has resource and syscall limits. The emulator and debug parser execute in the server process. Use only projects from trusted sources. Keep the service private because its server has no authentication.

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
