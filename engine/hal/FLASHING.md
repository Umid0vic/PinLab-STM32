# Program a Blue Pill with ST-LINK

**Check the hardware before writing.** This kit targets the STM32F103C8 with 64 KiB of flash at 0x08000000, 20 KiB of SRAM and no reserved bootloader area. Check your actual chip, board schematic and image origin. A valid vector table cannot establish which device the program was built for or what its code does. Only run firmware you trust. Programming can overwrite existing firmware, including a bootloader. Back up anything you need first.

## Choose a file

- **From CubeIDE** build your own project for STM32F103C8Tx. Look for its ELF under Debug or Release. To simulate that exact build, import the ELF under Cube tools, run it and download its flash kit. You can also use CubeIDE's Run or Debug command directly on your local project.
- **From PinLab** run a HAL or Cube source project, check its behavior and choose Cube tools → Download flash kit. It contains the flash bytes from that run, the same data in Intel HEX, a SHA-256 checksum and a local programming helper. Source simulation uses PinLab's bundled startup and HAL. A build in CubeIDE can generate different bytes.
- **From a Makefile project** run `make -j4` using an Arm GNU bare-metal toolchain. Substitute `build/bluepill.bin` for `bluepill.bin` in the commands below.

## Connect the probe

1. Power down the target before wiring. Set BOOT0 low to boot from main flash. Connect SWDIO to PA13, SWCLK to PA14, GND to GND, and NRST if supported. Follow the probe's requirements for target voltage reference. Use 3.3 V logic and a single suitable supply. Some probes expose a power output instead of a voltage reference.
2. Check any external devices and current limits. A PinLab lesson's red LED connects PB0 through a 330 Ω resistor to the LED anode with its cathode at GND. The built-in PC13 LED is active low. Connect a 3.3 V serial adapter RX to PA9 and common GND for the UART examples at 115200 baud, 8N1.
3. Power up and connect ST-LINK to your computer. Install STM32CubeProgrammer from ST and its probe drivers. Connect with SWD in CubeProgrammer, check the device and flash size, then disconnect before using the command line. If you have multiple probes, disconnect the others or specify `--serial`.

## Program locally

The cloud simulator cannot access your USB port. Extract the kit. Install Node.js 22.12 or later. Run the command below. This command checks the file size, vectors and SHA-256 digest. It does not access the device.

```sh
node flash_bluepill.mjs bluepill.bin
```

When you are ready to overwrite flash, run the command below. The helper uses STM32_Programmer_CLI on PATH. Use `--cli "/full/path/to/STM32_Programmer_CLI"` if necessary. On Windows, use the path to the .exe file.

```sh
node flash_bluepill.mjs bluepill.bin --flash
```

The command requests a write at 0x08000000, verification and reset. Check the programmer log for successful verification. Alternatively, open bluepill.hex in STM32CubeProgrammer, confirm its address, enable verification and choose Start Programming. Avoid changing option bytes or disabling protection. If connection fails, check power, GND, SWD pin order, BOOT0 and the probe serial number.

Repeat your tests on the physical board. Simulation omits electrical faults and does not guarantee clock accuracy, real-time behavior or full peripheral support. The local helper has been tested with a mock programmer. Physical board validation is still required.

[STM32CubeProgrammer](https://www.st.com/en/development-tools/stm32cubeprog.html) · [STM32F103C8](https://www.st.com/en/microcontrollers-microprocessors/stm32f103c8.html)
