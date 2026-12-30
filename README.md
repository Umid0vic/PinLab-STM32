# PinLab · STM32 learning kit

Write C, run it on an emulated ARM Cortex-M3, move a sensor control and watch the circuit respond. The target is an STM32F103C8 Blue Pill with an 8 MHz HSI reset clock, 64 KiB of flash and 20 KiB of SRAM. No physical board is required.

**New to programming?** Choose **Learn C** or **Lessons → C basics → Hello, STM32!**. Print a message, change it and check the result. The [beginner guide](C-COURSE.md) explains every line. The downloaded kit includes a complete workbook in `PinLab-C-Workbook.html`.

**Bringing your own code?** Open **Cube tools**. Try the multi-file example, upload a project ZIP, inspect a CubeMX pin configuration or run a compiled firmware image. See [CubeIDE, CubeMX and hardware](CUBE.md) for a complete exercise.

**Try a real HAL driver.** A new workspace starts with **Read a TMP102 over I²C**. Move **Temperature** from 22.5 to 30 °C and watch the LED light up. Open **Bus trace** and find the read from address `0x48`. The two data bytes change from `16 80` to `1E 00`. Returning users can open this project under **Lessons → STM32 HAL**.

For your first board experiment, choose **Blink with STM32 HAL** or follow [the guided experiments](LEARNING.md). To build for a real Blue Pill, start with a HAL lesson, choose **Export project**, extract it and run `make -j4` with Arm GNU installed. Read the [wiring and board build guide](engine/hal/README.md) before connecting hardware.

To design a circuit from scratch, open **My breadboard** from the project menu. Follow the [breadboard guide](BREADBOARD.md) to light an LED with two jumpers and a resistor. **Examples** has five more experiments with matching C programs.

## Run locally

The web app needs its Python compiler and emulator service. Opening `index.html` on its own cannot run the board.

### Docker Desktop or Docker Engine with Compose

1. Extract the kit. Open a terminal in the folder containing `compose.yaml`.
2. Run `docker compose up --build`. The first build downloads dependencies.
3. Open [http://127.0.0.1:3000](http://127.0.0.1:3000). After the first build, `docker compose up` can start the kit offline.

Stop with Ctrl+C. The Compose service listens on the local computer only. To change the host port, edit the first 3000 in `127.0.0.1:3000:3000`.

### Linux or WSL2

Use Python 3.12 with venv and the Linux `libseccomp2` package. The ZIP includes the built interface. A source checkout additionally needs Node 24 and npm to build the interface.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
# For a source checkout or after editing the interface
# (cd web && npm ci && npm run build)
.venv/bin/python -m uvicorn server:app --host 127.0.0.1 --port 3000 --no-access-log
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000). If `web/dist/index.html` is missing, run the parenthesized build command above without the comment marker. Run one server worker because board sessions live in memory.

## Workbench

- **Appearance**. Select the sun or moon in the toolbar to choose **Light**, **Dark** or **System** and change the editor text size. System follows your device by default. Your browser remembers both settings. The offline workbook follows your device theme.
- **Small screens**. Switch between **Simulator** and **Code & monitor** on a phone. Zoom in on the board to read pin labels in crowded circuits.
- **Projects**. Use the title menu to switch examples or start from **My HAL project** or **My project** (lab.h). The browser saves each project's code, sensor setup, breakpoints and lesson progress locally. Clearing site data removes those saves. The file menu beside the editor lets you download or import a C file, inspect a simulator ELF or restore an example.
- **Breadboard** opens a 420-hole board for the current program. Drag in a part and tap two sockets to add a jumper. Select a part to edit its leads, read current or adjust its value. Use **Probe** to measure voltages. **Circuit tools** opens file import, export, precise placement and wiring warnings. Use **Sensors** to return to the separate sensor circuit. Only one setup drives the STM32 at a time.
- **Place parts**. Choose **Add sensor** and drag the grip onto the canvas, or tap a part to add it. Drag a sensor or the external LED to move it. You can also focus a part and press the arrow keys. Hold Shift for smaller steps. Drag the background to pan, choose **Fit circuit** to see everything or **Reset layout** to tidy up without rewiring.
- **Auto** connects every device by default. Select a board pin to inspect it. Select the sensor name under **Sensor inputs** to inspect or remove a part. Moving parts keeps them connected.
- **Manual** starts with the existing wires. Newly added sensors have open terminals. Choose **Clear wires** to practice from scratch. Drag from a terminal to a board pin, or tap both ends in either order. To replace a connection choose another pin. Click a wire to unplug it, press Escape to cancel or choose **Undo circuit change** to go back one step.
- **Wiring** shows individual leads with dropdowns, suggested pins and troubleshooting hints. **Auto-connect all** replaces the manual connections with defaults. Switching to **Auto** instead lets you try the defaults and return to your saved manual connections. PinLab saves your wiring and layout per project in this browser.
- **Coding**. Edit `main.c`, then choose **Run** or press Ctrl+Enter / ⌘+Enter. Editing stops the previous run. **Restart board** rebuilds from the current source. Use **HAL drivers** to inspect ST’s implementations and headers. In the introductory projects you can open **lab.h** instead. These files are read-only. Build errors appear in the serial monitor.
- **Debugging**. Click a line number on an executable statement to add a breakpoint. When paused, use **Step** for one Thumb instruction and **Registers** to see the next instruction, CPU registers and peripheral registers. Click **HEX** to switch to decimal.
- **Measurements**. **Bus trace** shows I²C reads, writes and NACKs, SPI command and reply bytes, and DMA channel transfers. **Serial monitor** supports both transmit and receive. A sent message ends with a newline. **Plotter** shows the last ten seconds of a selected input and PB0. Its samples can miss fast pulses. Use the PB0 inspector for PWM frequency and duty.
- **Lessons**. The 54 projects span 26 C basics lessons, 14 Fundamentals exercises, 9 STM32 HAL projects and 5 breadboard experiments. The C course includes a second program to debug in every lesson, 26 flashcards and ten illustrated walkthroughs. **Lesson guide** reopens a Fundamentals or HAL lesson. The ZIP includes the original programs under `examples/` and solutions for C basics.

| Device | Automatic pins | Model |
| --- | --- | --- |
| Photoresistor | PA0 or PA3 | Linearized divider, 0 to 100% |
| TMP36 | PA0 or PA3 | −40 to 125 °C, 10 mV per °C plus 500 mV |
| Potentiometer | PA0 or PA3 | 0 to 3.3 V, 12-bit ADC |
| Momentary push button | PA1 | Press and hold for HIGH |
| PIR motion sensor | PA2 | Toggle between idle and detected |
| TMP102 | PB6 SCL, PB7 SDA | I²C1 address 0x48, −40 to 125 °C in 0.0625 °C steps |
| MCP3008 | PA4 CS, PA5 SCK, PA6 MISO, PA7 MOSI | SPI1, 10-bit single-ended channel 0 |
| HC-SR04 | PB6, PB7 | Trigger and level-shifted echo, 2 to 400 cm |
| External red LED | PB0 | Active high, 330 Ω, TIM3 channel 3 PWM |
| Onboard green LED | PC13 | Active low |
| Serial terminal | PA9, PA10 | USART1 TX and RX |

Up to two analog inputs fit at once. The first free pin is assigned automatically. The TMP102 and HC-SR04 share PB6 and PB7, so choose one of the two. Both can be used individually with the MCP3008, button, PIR and two analog inputs for up to six sensors. The two 3V3 sockets share a supply. All three GND sockets share ground. Each signal pin accepts one device terminal.

**Practice wiring** with [two step-by-step challenges](LEARNING.md#practice-manual-wiring). A device with open, conflicting or incompatible connections stops driving the simulated board. Analog signals can use ADC1 on PA0–PA7 and PB0–PB1. Button, PIR and external LED signals can move to other GPIOs on the two main headers. Read or drive the new pin in your C program. The board keeps running while you rewire. PWM remains on PB0. I²C1, SPI1 and the ultrasonic module use the signal pins listed above.

**Sensor wiring limits**. Auto and Manual use a logical simulation. A ready connection means the pins are compatible with the simulated device. These modes do not check your firmware’s GPIO configuration or calculate current. The breadboard estimates electrical behavior, including LED current and capacitor charging. Neither view models damage or changes exported code or CubeMX settings. Disconnect power before changing real wiring. Use a series resistor with an LED, pull I²C lines up to 3.3 V and level-shift the real HC-SR04 echo to 3.3 V.

## Scope and implementation

The kit compiles single-file and multi-file freestanding GNU C11 applications with Clang and LLD via Zig, then executes actual Thumb/Thumb-2 instructions using Unicorn. You can also write directly to the modeled registers or use inline ARM assembly. The first HAL build and the first build using some arithmetic helpers can take several seconds.

**STM32 HAL** projects include `stm32f1xx_hal.h`. They use ST’s [STM32F1 HAL v1.1.10 and CMSIS sources](engine/hal/SOURCES.md). The simulator and the exported project use the same application source, startup, linker script and drivers. The export includes a GNU Make build that produces ELF, HEX and BIN files. The simulator compiles with Clang and the board build uses Arm GCC. Before using a physical device, check the exact chip, boot setup, board pins and voltages. These projects have been tested in simulation and cross-compiled for the target. They have not been tested on physical hardware.

**Cube tools** lets you edit application sources and export them back into the original ZIP. PinLab uses its own startup, linker script, CMSIS and HAL for source builds. Import an ELF, HEX or BIN to execute the flash bytes produced by your toolchain. **Cube tools → Flash → Download flash kit** packages the current HAL or firmware image with a checksum and a Python helper for local programming with ST-LINK. Read the [hardware instructions](engine/hal/FLASHING.md) first.

**C basics**, **Fundamentals** and **Breadboard experiments** projects use [lab.h](engine/lab.h) and [simulator-specific timing helpers](engine/startup.c). Keep their ELF files for inspection. Use the HAL track for portable examples.

**Simulation limits**. GPIO, ADC1, USART1, TIM3 PWM, SysTick, I²C1, SPI1 and DMA1 are modeled for the exercises. The clock model covers 8 MHz HSI and HSE sources, the PLL and common bus dividers. Timing is approximate. Interrupts run without nesting or priority arbitration. Other STM32 peripherals, arbitrary I²C and SPI devices, USB, oscillator startup delays, a hosted C library and RTOS support are outside the model. See the [bus and DMA guide](engine/BUSES.md) and [engine reference](engine/README.md) for precise behavior.

**Privacy and access**. Use this service privately. Import sends the selected archive, configuration or firmware to the server. Run sends the current program. Re-exporting an imported project sends the original ZIP and your edits. Keep private projects on a locally hosted instance. The compiler runs under resource and syscall limits. The emulator and debug parser run inside the server process. This personal teaching tool has no authentication of its own. Avoid public deployment or processing untrusted projects.

## Development and verification

The client uses React, CodeMirror and SVG. See `web/src/cLessons.js`, `web/src/debugLabs.js`, `web/src/review.js`, `web/src/lessons.js` and `web/src/halLessons.js` for the curriculum. For development, run the Python service above and `npm run dev` in `web/` after installing the Node dependencies. Vite forwards API calls to port 3000.

```sh
.venv/bin/python -m unittest discover -s engine -t . -v
.venv/bin/python -m unittest discover -s tests -v
(cd web && npm test)
```

The example suite reads the actual lesson sources with Node. With GNU Make and `arm-none-eabi-gcc` plus its binutils on PATH, run `.venv/bin/python tests/verify_gcc.py` to export every HAL project, verify that main.c is unchanged, compile with GCC and check the resulting ELF in the simulator. The optional browser walkthrough uses Python Playwright and a Chromium installation. With a built server listening on port 3000, run `python tests/browser.py`, `python tests/browser_course.py`, `python tests/browser_cube.py`, `python tests/browser_appearance.py`, `python tests/browser_wiring.py` and `python tests/browser_breadboard.py` from an environment with these installed. Override the address with `PINLAB_URL`.

## Further reading

- [C, byte by byte](https://umid0vic.github.io/c-lang/) by umid0vic informed the C course. Each lesson links to a chapter. The programs, debugging tasks and flashcards were written for this simulator.
- [STM32CubeIDE](https://www.st.com/en/development-tools/stm32cubeide.html) and [STM32CubeMX](https://www.st.com/en/development-tools/stm32cubemx.html)
- [STM32F103C8 product page and datasheets](https://www.st.com/en/microcontrollers-microprocessors/stm32f103c8.html)
- [ST RM0008 reference manual](https://www.st.com/resource/en/reference_manual/cd00171190.pdf)
- [STM32-base Blue Pill pinout and board variants](https://stm32-base.org/boards/STM32F103C8T6-Blue-Pill.html)
- [Arm Cortex-M3 documentation](https://developer.arm.com/Processors/Cortex-M3)
