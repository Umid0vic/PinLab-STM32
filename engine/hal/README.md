# Build for an STM32F103C8 Blue Pill

**Core/Src/main.c** is the C program from PinLab. The HAL lessons use ST's STM32F1 HAL v1.1.10, CMSIS and a startup file for the STM32F103xB family. The included linker script targets 64 KiB flash at 0x08000000 and 20 KiB SRAM. The chip uses the internal 8 MHz HSI clock at reset. Startup calls SystemCoreClockUpdate before main and provides a weak SysTick_Handler that calls HAL_IncTick.

## Build with GNU Arm Embedded

Install GNU Make and an Arm GNU bare-metal toolchain with arm-none-eabi-gcc, binutils and libgcc. Use a shell with mkdir, such as Linux, macOS or WSL2. Run the following in the folder containing Makefile.

```sh
make -j4
```

The build produces build/bluepill.elf for debugging, build/bluepill.hex with flash addresses, build/bluepill.bin and a map. Run `make clean` before rebuilding if changing compiler options. The build does not program the board.

A project exported from PinLab already has your selected main.c in place. The full PinLab kit starts with the TMP102 I²C program. The CubeIDE sample ZIP instead contains a multi-file PB0 and UART exercise. To switch examples, copy a file from `examples/15-hal-blink.c` through `examples/23-hal-spi-dma.c` over `Core/Src/main.c` after saving your own changes. In the full kit, the examples folder is two levels above this Makefile. In the standalone example pack it is next to the Makefile. The source targets freestanding C without a hosted C library.

## Wire only the parts required by your example

Use a common ground, 3.3 V logic and a single appropriate power supply. Check your actual board markings and schematic. Power down before rewiring. The built-in PC13 LED is active low. The examples below use an external active-high LED.

| Program | Connections |
| --- | --- |
| All HAL examples | PB0 through a 330 Ω resistor to the LED anode, LED cathode to GND. |
| Serial output | PA9 (USART1 TX) to the RX of a 3.3 V USB-to-UART adapter. Connect GND and set 115200 baud, 8N1. The Blue Pill USB socket is not a UART adapter. |
| TMP102 with polling or DMA | PB6 to SCL, PB7 to SDA. V+ at 3.3 V, ADD0 to GND for address 0x48. Both I²C lines need pull-ups to 3.3 V, typically 4.7 kΩ each. Check the breakout for existing pull-ups. |
| MCP3008 with polling or DMA | PA4 to active-low CS, PA5 to CLK, PA6 to DOUT, PA7 to DIN. VDD and VREF to 3.3 V, AGND and DGND to GND. Wire a 10 kΩ potentiometer between 3.3 V and GND with its wiper on CH0. Add local supply decoupling per the datasheet. |
| ADC1 with DMA | 10 kΩ potentiometer from 3.3 V to GND, wiper to PA0. |
| DMA memory copy and UART DMA | No additional bus hardware. UART DMA uses DMA1 channel 4 and the USART1 IRQ. |

For a physical test, verify the part number, wiring, boot configuration and flash size. Preserve any firmware you need before programming. Use a suitable ST-LINK with SWDIO, SWCLK, ground and the probe's required target voltage reference. Start with the blink lesson and compare the other examples with their simulator output. A successful build or simulation cannot guarantee electrical or timing behavior on a particular board.

## STM32CubeIDE

The simplest way to keep the exact project is to import it as an existing Makefile project with the Arm GCC toolchain. If CUBEIDE.md is present, follow its import steps. If copying main.c into a CubeMX-generated project instead, select STM32F103C8Tx, enable the relevant HAL modules and use the 8 MHz HSI clock. Call SystemCoreClockUpdate before HAL_Init if the generated startup does not synchronize the reset clock. Keep one startup file, one SysTick handler calling HAL_IncTick and a single definition of each DMA and UART interrupt handler. Reconcile generated MSP pin setup with the initialization already in main.c. Regenerating CubeMX files can overwrite edits.

## What transfers

The same HAL program and driver sources are used in both environments. The simulator compiles with Clang and the Makefile uses GCC. Different machine code and timing are expected. The simulator implements selected STM32 peripherals and assumes ideal signals. These examples have been cross-compiled and simulated. They still need validation on physical hardware. The C basics and Fundamentals lab.h exercises use simulator timing calls and are excluded from this export.

To test this GCC build, open **Cube tools** in PinLab and select `build/bluepill.elf`. For physical programming, follow [FLASHING.md](FLASHING.md). The included helper checks the file in a dry run by default.

See SOURCES.md for vendor versions and licenses.
