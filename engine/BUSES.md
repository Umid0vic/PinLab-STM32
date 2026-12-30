# STM32 HAL, serial buses and DMA

Choose a HAL lesson to start with a complete `main.c`. The program includes `stm32f1xx_hal.h` and runs the STM32F1 HAL drivers on the simulated Cortex-M3. The board starts on the 8 MHz HSI clock. The supplied startup runs `SystemCoreClockUpdate()` before `main`. Call `HAL_Init()` to start the 1 ms SysTick interrupt. The default `SysTick_Handler` calls `HAL_IncTick()`, which advances the clock used by HAL timeouts and `HAL_Delay()`.

## Read a TMP102 over I²C

I2C1 uses PB6 for SCL and PB7 for SDA. These pins also serve the ultrasonic sensor. Use one device at a time. The TMP102 has 7-bit address `0x48`. STM32 HAL expects this address shifted left by one. With I2C1 initialized as in the lesson, read the temperature register at pointer zero.

```c
uint8_t data[2];
if (HAL_I2C_Mem_Read(&bus, 0x48 << 1, 0, I2C_MEMADD_SIZE_8BIT,
                     data, 2, 100) == HAL_OK) {
    int16_t raw = (int16_t)((data[0] << 8) | data[1]);
    float celsius = raw / 256.0f;
}
```

A normal-mode reading of 23.5 °C produces `0x48 W 00` and `0x48 R 17 80` in the bus log. The 12-bit signed code is left-aligned and advances by 0.0625 °C per count. Disconnecting the device or addressing a different sensor gives a NACK. The model implements the register pointer, software reset, repeated START, ADDR clearing, ACK handling for one- and two-byte reads, and STOP. It omits conversion delays, alert output, bus contention and clock stretching.

## Read an MCP3008 over SPI

Configure SPI1 for 8-bit, MSB-first, full-duplex master transfers. PA5 is SCK, PA6 is MISO and PA7 is MOSI. Initialize PA4 as an output and set it high. Hold it low for all three bytes of a transaction.

```c
uint8_t tx[3] = {0x01, 0x80, 0x00}, rx[3];
HAL_GPIO_WritePin(GPIOA, GPIO_PIN_4, GPIO_PIN_RESET);
HAL_StatusTypeDef status = HAL_SPI_TransmitReceive(&spi, tx, rx, 3, 100);
HAL_GPIO_WritePin(GPIOA, GPIO_PIN_4, GPIO_PIN_SET);
if (status == HAL_OK) {
    int ch0 = ((rx[1] & 3) << 8) | rx[2];
}
```

The kit drives single-ended channel 0, from 0 to 1023. A value of 678 produces `TX 01 80 00 RX 00 02 A6`. A disconnected input or inactive chip select returns `FF FF FF`. Check the bus log to distinguish this from a valid full-scale response of `00 03 FF`. Clock edges and sampling phase are abstracted into byte transfers.

## Follow a DMA transfer

Enable the DMA1 clock and use the channel assigned to the peripheral. Link the DMA handle with `__HAL_LINKDMA`. For interrupt transfers enable the channel IRQ and call `HAL_DMA_IRQHandler` from its handler. USART1 transmission also needs the USART1 IRQ and `HAL_UART_IRQHandler` for the final transmit-complete callback. SPI full duplex uses both channel IRQs. Release PA4 after the completion callback. I²C memory writes also use the I2C1 event IRQ to signal completion.

| DMA1 channel | Request | Example |
| --- | --- | --- |
| 1 | ADC1 | `HAL_ADC_Start_DMA` |
| 2 and 3 | SPI1 receive and transmit | `HAL_SPI_TransmitReceive_DMA` |
| 4 and 5 | USART1 transmit and receive | `HAL_UART_Transmit_DMA`, `HAL_UART_Receive_DMA` |
| 6 and 7 | I2C1 transmit and receive | `HAL_I2C_Mem_Write_DMA`, `HAL_I2C_Mem_Read_DMA` |

For a memory copy, use an idle channel and `HAL_DMA_Start` with `HAL_DMA_PollForTransfer`. Watch CNDTR count down and check the DMA1 ISR flags. The log shows item count times memory width. A copy of four 32-bit words appears as `CH1 Memory copy 4 × 4 B`. A memory source may be in flash or SRAM. The destination must be SRAM. Invalid memory ranges raise a transfer-error flag.

DMA progresses in bounded batches between CPU slices. The simulator models transfer widths, address increments, half and complete flags and basic circular reloads. The interrupt controller dispatches enabled requests without nesting or priority arbitration. Keep callbacks short. Transfer duration, bus throughput, simultaneous channel arbitration and interrupt latency are approximate. The examples exercise polling, I²C memory reads, SPI full duplex and the DMA paths above. Slave modes, arbitrary peripherals and other HAL operations may require real hardware.

## Verify the drivers

Run `python -m unittest -v engine.test_buses` in the configured project environment. The tests include working C examples of DMA handle setup, IRQ handlers and callbacks. The engine's `tmp102` input takes a temperature in degrees Celsius and `mcp3008` takes an integer code. Set either to `None` to disconnect it. Each tick returns up to 256 new transactions under `bus`, with virtual milliseconds, the controller name and a description.
