# STM32F1 HAL and CMSIS sources

This kit includes an unmodified subset of the following released drivers and headers.

| Source | Release | Included files | License |
|---|---|---|---|
| [STMicroelectronics STM32F1 HAL Driver](https://github.com/STMicroelectronics/stm32f1xx-hal-driver/tree/v1.1.10) | v1.1.10 | HAL core, GPIO, RCC, Cortex, DMA, I2C, SPI, UART, ADC, TIM, Flash, PWR and associated headers | [BSD 3-Clause](Drivers/STM32F1xx_HAL_Driver/LICENSE.md) |
| [STMicroelectronics CMSIS Device F1](https://github.com/STMicroelectronics/cmsis-device-f1/tree/v4.3.4) | v4.3.4 | STM32F103xB device definitions and system file | [Apache 2.0](Drivers/CMSIS/Device/ST/STM32F1xx/License.md) |
| [Arm CMSIS 5](https://github.com/ARM-software/CMSIS_5/tree/5.9.0) | 5.9.0 | Cortex-M3 compiler and core headers from CMSIS/Core/Include | [Apache 2.0](Drivers/CMSIS/LICENSE.txt) |

The HAL configuration, startup vector table, freestanding memory helpers, GNU Make build and linker script are specific to this kit. Retain the accompanying vendor licenses when distributing the code and binaries.
