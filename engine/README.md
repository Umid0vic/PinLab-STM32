# The simulated STM32F103C8

Start with `main.c` or import an STM32F103C8 project. Clang targets ARMv7-M, Thumb-2, Cortex-M3 and the soft-float ABI. LLD places the result in a 64 KiB flash and 20 KiB SRAM memory map. For a source build, Unicorn reads the vector table, runs the reset handler, initializes globals and stops at `main`. The first Run or Step continues from there. A return from `main` ends the simulation.

For a physical Blue Pill, use **Export project** on a HAL example and build it with Arm GCC. See the [board guide](hal/README.md) for toolchain, wiring and voltage requirements. The **Download simulator ELF** option is intended for inspection. The introductory lab.h programs use supervisor calls for sleeping and completion that only work in PinLab.


The production [Blood WebAssembly model](blood/README.md) calculates GPIO pin states, clocks, ADC sequences, PWM, SysTick, interrupt selection, serial-bus register transitions, and DMA transfer plans. Python supplies the register state, device queues, CPU memory access, and timing for these calculations. The browser build also uses the model for its numerical breadboard solver. Both simulator modes use the same compiled artifact.

## STM32 HAL programs

Include `stm32f1xx_hal.h` to use the STM32F103xB CMSIS definitions, the [bundled ST drivers](hal/SOURCES.md), hardware vector table and hardware startup. The simulator builds and caches the trusted driver files separately from main.c. It supplies the preprocessed HAL definitions and links only the code needed by your program. Application files can include a project-specific `main.h`, GPIO setup, driver initialization and interrupt handlers.

The startup sets the CMSIS clock variable to the 8 MHz HSI reset frequency. Call `HAL_Init()` before enabling the GPIO and peripheral clocks. The weak SysTick handler calls `HAL_IncTick()` every millisecond. If you replace it, keep that call so HAL delays and timeouts work. The HAL examples include pin, peripheral and interrupt configuration. The [bus guide](BUSES.md) explains the controller registers, wiring and DMA channel mapping.

## Import a CubeMX or CubeIDE project

Generate C for the STM32F103C8, then ZIP one project containing `main.c`, the application sources and their headers. The importer accepts the current `Core/Src`, `Core/Inc` layout and the older `Src`, `Inc` layout. An `.ioc` file describes configuration and pins. Generate code in CubeMX to obtain a runnable C project.

PinLab builds each application source separately. It supplies its own startup, memory helpers, linker script, CMSIS, system clock source and HAL configuration. The simulator ignores project build scripts and IDE compiler flags. Middleware, RTOS ports and project-specific driver packages can require adaptation. All required application code must fit in flash and SRAM.

A project may contain up to 64 application files including 24 C files, with at most 128 KiB per file and 512 KiB combined. Use literal includes such as `#include "gpio.h"`. The compiler resolves these in memory, checking the source directory, `Core/Inc`, `Inc`, the project root and the conventional source directories. Header expansion is bounded to 24 nesting levels, 256 include directives and 2 MiB per translation unit. Include guards prevent accidental recursion. Breakpoints and highlighted lines refer to `main.c`.

## Run a compiled firmware image

Import an ARM ELF, Intel HEX or raw BIN image linked at `0x08000000`. The loader maps up to 64 KiB of flash and initializes the stack pointer and Thumb reset vector from the image. Step begins at reset, including startup instructions. Registers, disassembly, peripheral state and sensor inputs remain available. Binary mode has no source line information, `main` return hook or PinLab supervisor services. An imported program can wait forever if it polls an unsupported device. Use Pause and inspect the program counter to diagnose a wait.

## Fundamentals programs

```c
#include "lab.h"

int main(void) {
    serialBegin(115200);
    pinMode(LED_BUILTIN, OUTPUT);
    while (1) {
        int raw = analogRead(PA0);
        digitalWrite(LED_BUILTIN, raw < 2048 ? LOW : HIGH);
        serialPrintInt(raw);
        serialWrite('\n');
        delay(100);
    }
}
```

Connect a potentiometer or photoresistor to PA0. The onboard LED lights when the input falls below half-scale. The Blue Pill connects this LED to the supply, so PC13 sinks current when driven low. The external LED on PB0 works in the opposite direction.

The introductory track accepts freestanding GNU C11, inline Thumb assembly and literal includes of [lab.h](lab.h) or the provided subsets of `stdint.h`, `stddef.h` and `stdbool.h`. Floating-point arithmetic runs through software routines. The first build needing these or 64-bit division may take several extra seconds while Zig builds its bundled arithmetic helpers. The kit omits a hosted C library, `printf`, an RTOS and a filesystem. Use the serial helpers below for output. Keep the introductory examples in a single file.

## Pins and helpers

The table gives the automatic connections. In Manual mode, the simulator sends the external GPIO levels in each tick's optional `inputs.patches` map. Each key is a pin name such as `PB1`. Its value is an integer from 0 to 4095. The digital threshold is 2048. Omitted pins in this map are undriven and can use configured pull resistors. Sending an empty map releases all patched inputs. Omitting the map selects the original fixed inputs. I²C, SPI and ultrasonic signals use separate device models. See the [wiring exercises](../LEARNING.md#practice-manual-wiring).

| Connection | Experiment |
| --- | --- |
| PA0 and PA3 | Call `analogRead(pin)` for a 12-bit sample from 0 to 4095. The reference is 3.3 V. Select one analog component per pin. |
| PA1 and PA2 | Configure `pinMode(pin, INPUT)` and sample with `digitalRead(pin)`. The button and PIR are active high. |
| PB0 | Configure `OUTPUT` with `pinMode`, then `digitalWrite(PB0, HIGH)` to light the external LED. Alternatively, `pwmWrite(PB0, percent)` configures TIM3 channel 3 at 1 kHz. Return to `pinMode(PB0, OUTPUT)` to leave PWM. |
| PC13 | Configure `LED_BUILTIN` as `OUTPUT`. Drive low for on and high for off. |
| PB6 and PB7 | `distanceCm()` generates a 10 µs trigger and measures the echo in centimeters. It returns -1 on timeout. |
| PA9 and PA10 | Start USART1 with `serialBegin(115200)`. Write text, an integer or a byte with `serialPrint`, `serialPrintInt` and `serialWrite`. Read a byte with `serialRead()`, which returns -1 when the input queue is empty. |

The sensor controls model ideal signals. A voltage of 0.5 V represents 0 °C on a TMP36. Each degree adds 10 mV. A brighter photoresistor divider and a higher potentiometer setting both give a larger code. Disconnected analog controls return zero. The bus devices have separate disconnect behavior described in the bus guide. The library also exposes GPIO modes `INPUT_ANALOG`, `INPUT_PULLUP`, `INPUT_PULLDOWN` and `OUTPUT_AF`. An external digital signal overrides the pull resistor.

## Registers and timing

The HAL track uses CMSIS register definitions. [lab.h](lab.h) defines structs for the introductory peripherals. [startup.c](startup.c) shows the register operations used by the helpers. Direct volatile reads and writes go through the same models.

| Block | Modeled behavior |
| --- | --- |
| RCC | AHB, APB1 and APB2 enable bits gate the modeled peripherals. Clock selection includes the 8 MHz HSI, an 8 MHz HSE and the main PLL. |
| GPIOA, GPIOB, GPIOC | CRL and CRH pin configuration, IDR input, ODR output, BSRR atomic set/reset and BRR reset. |
| ADC1 | Software-triggered single conversions. SQR3 selects the channel, EOC indicates completion and a DR read clears EOC. Channels 0–7 map to PA0–PA7 and channels 8–9 to PB0–PB1. Disconnected channels default to zero. |
| USART1 | BRR, UE, TE, RE, TXE, TC, RXNE and DR. The terminal transfers bytes immediately. Its RX queue holds up to 4096 bytes and each response includes up to 8192 TX bytes. |
| TIM3 | Up-counter with PSC, ARR, CNT and PWM mode 1 on channel 3. CCR3 sets the high time for PB0. |
| I²C1 | 7-bit master, combined register writes and reads, TMP102 at 0x48, NACK on disconnect. |
| SPI1 | 8-bit full duplex master, MSB first, MCP3008 channel 0 with PA4 chip select. |
| DMA1 | Seven channels, memory copy and selected transfers to and from ADC1, USART1, I²C1 and SPI1. See [request mapping](BUSES.md#follow-a-dma-transfer). |
| SysTick | CTRL, LOAD, VAL, COUNTFLAG and a C `void SysTick_Handler(void)` callback. Use `LOAD = 7999`, `VAL = 0` and `CTRL = 7` for a 1 ms interrupt at 8 MHz. Keep handlers brief and free of delays. The shortest supported interrupt period is 1 ms. |

A common CubeMX setup selects HSE, multiplies by nine in the PLL and divides APB1 by two. This yields a 72 MHz core clock, 36 MHz APB1 and 72 MHz APB2. TIM3 receives twice APB1 when the APB1 divider exceeds one. The model updates SysTick reload timing, USART1 baud calculation and TIM3 from the selected clocks. Oscillators become ready immediately. Flash latency and prescaler registers retain their configuration, but the model does not check safe operating speeds or reproduce clock startup and failure behavior.

`delay(ms)` and `delayUs(us)` suspend the foreground program. SysTick can still interrupt it. `millis()` and `micros()` return unsigned 32-bit virtual time since boot. Compute elapsed time by subtracting two unsigned timestamps so that wraparound is safe.

The CPU executes actual instructions. Timing is approximate. Busy code gets bounded instruction slices of up to 250 µs of virtual time, while sleep advances to the next event. A wall-clock budget keeps tight loops responsive, so an expensive tick may advance less time than requested. The plotter samples at UI updates and can miss short pulses. Use the PWM duty display to inspect fast PWM.

The board omits electrical transients, oscillator stabilization time, cycle-accurate bus timing, general NVIC interrupt routing, nested exceptions, USB and unlisted devices. Register definitions describe offsets. Unimplemented fields can retain values without producing hardware side effects. Invalid accesses outside mapped regions stop the simulation.

## ARM experiment · bit-banding

Cortex-M3 lets a word at a special address access one bit of an SRAM or peripheral location. To try it, configure PB0 as an output. GPIOB ODR is at `0x40010C0C`. Its byte offset from the peripheral region start is `0x10C0C`. Multiply that offset by 32, add four times the desired bit number and add the alias base `0x42000000`.

```c
pinMode(PB0, OUTPUT);
volatile uint32_t *led = (volatile uint32_t *)(0x42000000u + 32u * 0x10C0Cu);
*led = 1;
delay(250);
*led = 0;
```

This changes just bit 0 of GPIOB ODR. For SRAM start with `0x20000000` and use the alias base `0x22000000`. Use aligned 32-bit accesses. A read returns 0 or 1.

## Debugging

Set a breakpoint on an executable statement before running. A source line maps to its first DWARF statement address. Comments, blank lines and some declarations have no instruction. Step advances one Thumb instruction, including instructions inside a library function. While the PC is inside a helper, the editor uses the caller's line when available. Stepping from a sleep first advances to the next wake event. Use the register panel to see the next instruction, program counter, stack pointer, link register and selected peripheral values.

## Local verification

From the repository root with the Python dependencies installed, run the engine suite and the web lesson suite separately.

```sh
python -m unittest -v engine.test_engine engine.test_buses engine.test_cube_build
python -m unittest discover -s tests -v
```

The Python entry point also works without the web interface.

```python
from engine import Machine

board = Machine('''#include "lab.h"
int main(void) {
    serialBegin(115200);
    serialPrintInt(analogRead(PA0));
    return 0;
}''')
state = board.tick(100, {"adc": 2048})
assert state["serial"] == "2048"
assert state["stopped"] and not state["error"]
```

For a source project, pass `Machine(source, files)`. The first argument is the text of `main.c`. The second is a dictionary of the remaining relative paths and their C or header text. The [clock and project tests](test_cube_build.py) include a complete example. Use `Machine.from_binary(image)` for a raw flash image supplied as bytes.

Each call supplies the current input levels through `adc`, `adc3`, `button`, `motion`, `distance`, `tmp102` (degrees Celsius), `mcp3008` (CH0 code), optional new `rx` text and a list of source line numbers under `breakpoints`. A duration of 0 snapshots the board and -1 steps. Positive durations run in milliseconds. Use `state["clockHz"]` for HCLK in hertz, `state["time"]` for elapsed virtual milliseconds and `state["break"]` to detect a breakpoint.

Omit either bus sensor key or pass `None` to disconnect it. The `bus` array contains new transactions with fields `time`, `bus` and `detail`.

The `serial` field contains newly transmitted bytes decoded as UTF-8. Each nonempty line in this response, ignoring carriage returns, has one entry in `serialTimes`. It records the virtual time of the first byte in milliseconds. If a line spans requests, keep the timestamp of its first fragment.

## Host requirements

Run this development service privately on Linux with `libseccomp.so.2`, the pinned Python dependencies and a writable temporary directory. Clang reads the source through standard input. A syscall filter denies opening files even from preprocessor macros and inline assembler directives. LLD uses fixed arguments with dependent-library lookup disabled. Both subprocesses have CPU, memory, output and wall-time bounds. The arithmetic helper build uses only trusted bundled sources in a separate temporary directory.

These controls support local experimentation. The emulator and debug parser run in the application process. Keep the service behind the private preview or a loopback port and avoid exposing it to untrusted users.
