# Learn STM32 with PinLab

Start with [C from the beginning](C-COURSE.md) if you are new to programming. Open **Lessons → STM32 HAL** to work with portable application code. Choose **Lessons → Fundamentals** to learn C, registers and instruction stepping with the simulator helpers. All three tracks are available from the start.

## Your first HAL experiment

1. Open **Read a TMP102 over I²C**. If the board says **Ready**, choose **Run**. Set **Temperature** to 22.5 °C. For precise values on the TMP102 and MCP3008, type in the number beside the slider and press Enter. PinLab rounds to the nearest sensor step and limits the result to the available range. Find `TMP102: 22.5000 C` in **Serial monitor**.
2. Open **Bus trace**. The STM32 writes `00` to select the temperature register, then reads `16 80` from the device at `0x48`. In normal mode, divide the signed 16-bit word `0x1680` by 256 to get 22.5 °C. The driver takes a shifted address, written as `0x48u << 1`.
3. Compare 29.9375 and 30 °C. The LED lights at 30 °C, when the received bytes become `1E 00`. Try −0.0625 °C and predict why the bytes are `FF F0`.
4. Click the TMP102, then **Disconnect sensor**. Find the NACK in the trace and the error message in the serial monitor. Reconnect it with **Add sensor**. Inspect the failure branch after `HAL_I2C_Mem_Read`.
5. Change `30 * 16` to `25 * 16` in main.c. Choose **Run** and check your new threshold. Choose **Export project** to keep this exact edited version for a physical Blue Pill.

### Compare polling with DMA

Run **Sample an MCP3008 over SPI**. At a channel 0 code of 512, the SPI trace shows the command `01 80 00` and the response `00 02 00`. Now open **Exchange bytes with SPI DMA**. Compare the returned bytes and the extra DMA1 channel 2 and 3 entries. Inspect where the program releases PA4. What would happen if it released chip select before the final clock pulse?

For the temperature sensor, compare **Read a TMP102 over I²C** with **Read temperature with I²C DMA**. Find the receive buffer, DMA1 channel 7 interrupt handler and completion callback. Which code reads the sample, and how does it know that both bytes have arrived? See the [bus guide](engine/BUSES.md) for channel assignments and limits.

## Your first Fundamentals experiment

At exactly 40% light, should the night light turn on? Predict the result before you look at the code.

1. Open **Automatic night light** from the project menu. If the board says **Ready**, choose **Run**. On small screens, switch between **Simulator** and **Code & monitor**.
2. Move **Light level** to 39%, 40% and 41%. Wait for a new line in **Serial monitor** after each change. The red LED should light only at 39%.
3. Find `int on = light < 40;` in **main.c**. A true comparison gives 1 and a false one gives 0. Change `<` to `<=`. Editing stops the board. Choose **Run** and repeat. Only the result at 40% should change.
4. Open **Plotter** and sweep the slider across the threshold. Compare the yellow input with the green LED output. The program waits 500 ms between decisions. Try reducing the wait to 100 ms.

PinLab saves each project in this browser. Use **File options → Download main.c** to keep a copy. **Restore original code** resets that project's code, sensor connections and breakpoints.

## Follow a signal

Open **Wiring** to trace the connections. PA0 means port A, pin 0.

- **Input** — Click the photoresistor. The 12-bit analog-to-digital converter (ADC) maps 0–3.3 V to codes 0–4095. At 1.65 V, expect about 2048.
- **Decision** — Code before `while (1)` sets up the board once. Each loop samples PA0 with `analogRead(PA0)`, calculates a percentage and compares it with the threshold.
- **Output** — LOW represents 0 V and HIGH represents 3.3 V. PB0 drives the red LED through a 330 Ω resistor to ground, so HIGH lights it. The onboard LED on PC13 lights on LOW.

Try **Add sensor**. A second analog sensor uses PA3 when PA0 is occupied. Check **Reference** for examples and **lab.h** for function declarations.

## Practice manual wiring

### Recover a missing temperature reading

1. Open **Read a TMP102 over I²C**. Use **Auto**, start the board and set the input to 31 °C. Watch the red LED and the serial output.
2. Select **Manual**. Click the wire from SCL to unplug the clock. Check **Bus trace** for a NACK and **Serial monitor** for a failed read.
3. Drag SCL to PB6, or tap SCL and then PB6. The next complete measurement should read 31 °C. Drag the sensor itself across the canvas. A change of position leaves the measurement alone.
4. Choose **Clear wires**. Can you restore the measurement and the light from memory? Open **Wiring** for hints or to choose pins from a list. The board keeps running as you connect each lead.

<details>
<summary>Check the six connections</summary>

| Terminal | Blue Pill pin | Purpose |
| --- | --- | --- |
| TMP102 GND | GND | Ground |
| TMP102 3V3 | 3V3 | Power |
| TMP102 SDA | PB7 | I²C data |
| TMP102 SCL | PB6 | I²C clock |
| LED A | PB0 | Active-high drive through the illustrated 330 Ω resistor |
| LED K | GND | Return path |

The I²C breakout includes pull-ups in this model. Use **Undo** to back out a mistake. Switching to **Auto** lets you compare the working circuit with your manual setup.

</details>

### Read a different ADC channel

1. Open **Automatic night light** in **Fundamentals**. Set light to 75% and start the board. The program reads PA0 and the external LED should be off.
2. Select **Manual**. Move the photoresistor signal **S** from PA0 to PB1. Keep **+** on 3V3 and **–** on GND. The old PA0 channel now returns zero, so the program turns the light on even in bright conditions.
3. Change the photoresistor input in the C source from `PA0` to `PB1` wherever it is configured or sampled. Choose **Run** and move the slider again. Check the PB1 trace under **Plotter**. PB1 maps to ADC1 channel 9.
4. For another challenge, move LED **A** to PB10 and change the output setup and writes to match. LED **K** stays on ground. The builtin PC13 LED remains independent.

These exercises use the simulator's logical connections. Use **Restore original code** only if you want to discard your project edits, breakpoints and wiring.

## A route through the lessons

Choose a title under **Lessons**. Reopen **Lesson guide** for the challenge and quiz. Correct answers record your progress.

| Lessons | What to practice | Test yourself |
| --- | --- | --- |
| 1–3 | Digital pins and serial commands | Control the same LED from a button, then by sending `1` and `0`. |
| 4–7 | ADC scaling, sensor calibration and PWM | Explain why the knob can set LED brightness even though PB0 switches between two voltages. |
| 8–10 | Motion, distance and elapsed time | Count each motion event once and keep a button responsive during a blink. |
| 11–13 | GPIO registers, interrupts and Thumb assembly | Trace an output change to a register write and step through a bit shift. |
| 14 | Smart porch light | Combine the photoresistor and PIR sensor. Explain why 40% light can produce two different results depending on the previous reading. |
| 15–16 | HAL GPIO and UART | Toggle an LED and confirm the same state on USART1. |
| 17–18 | I²C and SPI | Decode temperature and external ADC readings from the bytes in Bus trace. |
| 19–21 | DMA memory copy, UART TX and ADC RX | Compare polling with completion interrupts. Explain why the UART needs its own IRQ. |
| 22–23 | I²C and SPI with DMA | Follow sensor bytes through DMA and identify the point at which the CPU can consume them. |

## See the processor execute your code

When you choose **Run**, Clang compiles C into ARM Thumb instructions. LLD links them with startup code and helper functions into an ELF file. PinLab loads it into an emulated Cortex-M3. Startup code initializes memory and calls `main`.

The board has 64 KiB of flash for code and constants and 20 KiB of SRAM for changing data and the stack. Processor registers hold working values. **PC** points to the next instruction and **SP** tracks the stack. C code controls hardware by writing to the addresses of peripheral registers such as **GPIOB_ODR**.

1. Open **Write a Thumb instruction** and set the potentiometer to 50%.
2. Click line number 10 beside `__asm__` to set a breakpoint. Choose **Run**. In **Registers**, find `lsrs`, a logical shift right. Switch **HEX** to **DEC** to read the values in decimal.
3. Choose **Step one ARM instruction**. The shift drops eight bits, changing 2048 to 8. One C statement can take several instructions, so the highlighted line may stay put.
4. Click the line number again to remove the breakpoint. Choose **Resume** and check **Serial monitor** for `Level: 8`.

## Moving to a physical board

1. Start with **Blink with STM32 HAL**. Use **Export project**. The archive keeps your edited `Core/Src/main.c` unchanged, together with the ST drivers, CMSIS, startup, linker script and Makefile. **File options → Import C file** lets you bring a compatible main.c back into the simulator.
2. In the extracted BluePill directory, run `make -j4` with GNU Make and the Arm GNU bare-metal toolchain installed. The board build targets the STM32F103C8 at the 8 MHz HSI reset clock. It produces ELF, HEX and BIN files. It does not flash your board.
3. Review the [wiring and STM32CubeIDE instructions](engine/hal/README.md). PB0 drives the external LED. The onboard LED on PC13 is active low. For serial output, use a 3.3 V USB-to-UART adapter at 115200 baud, 8N1. Start with the LED and then add one device at a time.
4. Compare the same boundary values, serial messages and LED states on your physical board. The simulator uses approximate time and ideal inputs. Check timing, pull-ups, power and interrupt interactions on real hardware.

For a multi-file application, follow [the CubeIDE and CubeMX exercise](CUBE.md). To simulate your exact build, import its ELF, then see the [ST-LINK guide](engine/hal/FLASHING.md) before programming a physical device.

The C basics and Fundamentals tracks use `lab.h` timing and I/O helpers specific to PinLab. To port one of those exercises, keep the application logic and replace the simulator calls with HAL, LL or register code. For instance, compare the two blink lessons. The HAL one enables the port clock, configures PB0 with `HAL_GPIO_Init`, and uses `HAL_Delay`.

Check the [STM32F103C8 documentation](https://www.st.com/en/microcontrollers-microprocessors/stm32f103c8.html) and board schematic for voltages and current limits. Verify common ground and LED resistors. Reduce the HC-SR04's 5 V echo to 3.3 V with a suitable divider or level shifter. Repeat your boundary tests with real signals. Sensors need calibration, buttons can bounce and timing can differ.
