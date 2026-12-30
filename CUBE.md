# From CubeMX to a Blue Pill

PinLab targets the STM32F103C8 with a Cortex-M3, 64 KiB of flash at `0x08000000` and 20 KiB of SRAM. Use **Cube tools** on the toolbar. On a small screen you can also find it in **File options** beside the editor.

| What you have | What to import | What you can do |
| --- | --- | --- |
| A CubeMX pin configuration | `.ioc` | Check the MCU, pin names, signals and labels. Generate C in CubeMX before simulating. |
| A CubeIDE or CubeMX C project | A ZIP of one project directory | Edit application C and headers. Build against the bundled STM32F1 HAL. Set breakpoints in main.c. Export the edited project. |
| Firmware built by CubeIDE or your own toolchain | `.elf`, Intel `.hex` or raw `.bin` | Run the linked flash bytes from reset. Inspect registers and step through instructions. Download those same bytes for local programming. |
| A PinLab HAL lesson | **Lessons → STM32 HAL** | Edit and run the code, then export a CubeIDE Makefile project or download the current flash image. |

The **C basics** and **Fundamentals** lessons use simulator services in `lab.h`. To take a program to a real board, use a HAL lesson as a starting point and move your application logic into it.

## Experiment 1 · Change the blink interval

1. Choose **Cube tools → Import → Try a sample project**. Review PB0, PA9 and PA10 in the pin report. Choose **Open project** and **Run**.
2. Watch the red LED on **PB0**. At 115200 baud the serial monitor alternates between `LED ON` and `LED OFF`. The time between messages is about half a second. A full cycle includes both intervals.
3. Choose **Project files → Core/Inc/main.h**. Change `BLINK_PERIOD_MS` from `500U` to `100U`. The suffix U means an unsigned integer. Predict the number of complete cycles per second, then choose **Run** again. Expect about five.
4. Follow the call to `HAL_GPIO_TogglePin` in main.c. Find the pin configuration in `Core/Src/gpio.c` and the baud rate in `Core/Src/usart.c`. Switch back to main.c and click an executable line number to pause there on the next run.
5. Choose **Cube tools → Project → Export edited ZIP**. Open the exported header to check your edit. Save the original ZIP as a backup.

The sample is a hand-written multi-file application in the CubeMX directory layout. Its `reference/BluePill.ioc` documents the pins. To experiment with generating code, copy this configuration to a separate directory. Generating new sources over the sample may replace the application.

## Experiment 2 · Bring your own CubeMX project

1. In [STM32CubeMX](https://www.st.com/en/development-tools/stm32cubemx.html), select **STM32F103C8Tx**. For a first project enable Serial Wire debugging, set PB0 to GPIO output, and choose USART1 asynchronous mode on PA9 and PA10 at 115200 baud. Start with the internal 8 MHz HSI clock.
2. Set the toolchain to **STM32CubeIDE**. Generate the C project. In `Core/Src/main.c`, in the generated infinite loop after peripheral initialization, insert the following two lines **inside a USER CODE section**. Preserve all generated markers.

```c
HAL_GPIO_TogglePin(GPIOB, GPIO_PIN_0);
HAL_Delay(250);
```

3. Save, build once in [STM32CubeIDE](https://www.st.com/en/development-tools/stm32cubeide.html) and ZIP the project directory. Keep the directory structure, including `.ioc`, `.project`, `.cproject`, drivers and linker files. Exclude build outputs and workspace caches. Choose **Cube tools → Import** and select the ZIP.
4. Check the target and pin map. Use **Open project → Run** and look for two complete PB0 cycles per second. The onboard LED on PC13 is a separate active-low output. For other projects connect matching parts with **Add sensor** and verify their pins under **Wiring**. The pin report does not automatically connect components.
5. Edit the application files. A re-export overlays edits on the archive and keeps the original project metadata, configuration and drivers. It excludes common build artifacts, Debug, Release, build and workspace caches. Keep your own original and check changes before regenerating code in CubeMX.
6. In CubeIDE, use **File → Import → General → Existing Projects into Workspace** in a clean workspace. Choose the extracted project or select its archive. Check the configured toolchain, device, memory layout and build scripts, then build. A project with only CubeMX metadata may need to be generated for CubeIDE first.

**Starting with a HAL lesson instead?** Choose **Export project**. The generated BluePill directory includes `.project`, `.cproject`, a GNU Makefile, startup, linker script, ST drivers, licenses and `CUBEIDE.md`. These lessons initialize devices in C and have no generated CubeMX configuration. Install GNU Make and Arm GNU bare-metal tools on PATH. If the IDE lacks the Cross GCC extension, use **C/C++ → Existing Code as Makefile Project** or run `make -j4` from the directory containing the Makefile.

## Experiment 3 · Simulate and program one build

1. Build the project with your chosen desktop toolchain. A generated CubeIDE project usually places the ELF under Debug or Release. The example Makefile produces `build/bluepill.elf`. The downloadable kit includes three matching GCC outputs under `sample/`.
2. In **Cube tools → Import**, choose that ELF and **Open firmware**. Confirm that the initial stack pointer looks like an SRAM address and the reset vector is an odd flash address. Cortex-M uses the low bit of a code pointer for Thumb state.
3. Choose **Step** to inspect startup or **Run** to observe the program. Compare the LED, serial text and sensor response with the source run. Binary mode starts at reset and has no C line breakpoints. The image supplies its own startup code.
4. Choose **Cube tools → Flash → Download flash kit**. Check the SHA-256 digest shown in the panel. It covers the actual flash bytes. The kit includes a matching BIN, HEX, digest, local helper and wiring instructions. ELF debugging information is outside the flash image. Gaps between populated regions in ELF or HEX are filled with `0xFF`.
5. Extract the kit. In the directory containing `bluepill.bin`, run `python3 flash_bluepill.py bluepill.bin` for a file check. This leaves the device untouched. Read [FLASHING.md](engine/hal/FLASHING.md) to program locally with a 3.3 V SWD connection, ST-LINK and STM32CubeProgrammer.

**Programming can replace an existing bootloader.** Back up the device, check the exact chip and supply, keep BOOT0 low and verify the image origin. Only program trusted firmware. The hosted simulator has no direct USB access. The helper requires an explicit `--flash` to request writing, verification and reset. Verify the result on your physical board.

## Compatibility and troubleshooting

- **Source build differs from the IDE**. PinLab compiles application files with Clang and its own startup, linker script, CMSIS and HAL configuration. Project scripts, compiler flags, middleware, startup files, custom driver packages and C++ sources are excluded from simulation. Use a compiled image to preserve your own toolchain choices. An ELF cannot supply a missing simulated peripheral.
- **Header or symbol missing**. Use literal includes, UTF-8 C files and conventional `Core/Inc`, `Core/Src`, `Inc` or `Src` paths. Check the [engine guide](engine/README.md) for search paths and limits. Source mode expects freestanding GNU C11 without a hosted C library. Leave one definition of each handler, including SysTick, and call `HAL_IncTick()` every millisecond.
- **Project too large**. A ZIP can be up to 16 MiB, 64 MiB after decompression, and 4096 entries. Include one application main.c and at most one .ioc. PinLab compiles up to 24 C files and 64 application files total, at most 128 KiB per file and 512 KiB combined. Configuration files are limited to 512 KiB. ELF upload accepts up to 16 MiB of file data, HEX up to 1 MiB. The load image must fit in the target's 64 KiB starting at the base of main flash. Relocated and bootloader-offset images are unsupported.
- **The program waits forever**. Pause and inspect the next instruction and peripheral flags. Check pin assignments and the selected controller. PinLab models selected GPIO, ADC1, USART1, TIM3, SysTick, I²C1, SPI1 and DMA1 behavior. See [bus and DMA details](engine/BUSES.md). It supports common 8 MHz HSI/HSE and 64 or 72 MHz PLL configurations. Oscillator startup, instruction timing and interrupts are approximate. USB, an RTOS and arbitrary external devices are outside the model.
- **Saving and privacy**. Imported projects are kept in this browser using IndexedDB, with edits in local storage. Export a copy before clearing storage or leaving a temporary session. Import, compilation and ZIP export send data to your running simulator service. Run it locally for confidential code. Review any imported build scripts before opening a project on your computer.

The test suite checks project import and export, GCC builds, ARM execution, browser controls and the programming helper with a mock programmer. Desktop IDE import, CubeMX regeneration and physical flashing still require validation on your own installation.
