// Each assembled source is a standalone main.c for the STM32F103C8.
// Keep the application loop near the top and the supporting pin setup below it.
const header = '#include "stm32f1xx_hal.h"'

const ledSetup = `static void init_led(void) {
    __HAL_RCC_GPIOB_CLK_ENABLE();
    GPIO_InitTypeDef led = {
        .Pin = GPIO_PIN_0,
        .Mode = GPIO_MODE_OUTPUT_PP,
        .Pull = GPIO_NOPULL,
        .Speed = GPIO_SPEED_FREQ_LOW
    };
    HAL_GPIO_WritePin(GPIOB, GPIO_PIN_0, GPIO_PIN_RESET);
    HAL_GPIO_Init(GPIOB, &led);
}`

const serialSetup = `// 8 MHz HSI at reset. USART1 TX on PA9.
static void init_board(void) {
    HAL_Init();
    init_led();
    __HAL_RCC_GPIOA_CLK_ENABLE();
    __HAL_RCC_USART1_CLK_ENABLE();
    GPIO_InitTypeDef tx = {
        .Pin = GPIO_PIN_9,
        .Mode = GPIO_MODE_AF_PP,
        .Pull = GPIO_NOPULL,
        .Speed = GPIO_SPEED_FREQ_HIGH
    };
    HAL_GPIO_Init(GPIOA, &tx);

    uart.Instance = USART1;
    uart.Init.BaudRate = 115200;
    uart.Init.WordLength = UART_WORDLENGTH_8B;
    uart.Init.StopBits = UART_STOPBITS_1;
    uart.Init.Parity = UART_PARITY_NONE;
    uart.Init.Mode = UART_MODE_TX;
    uart.Init.HwFlowCtl = UART_HWCONTROL_NONE;
    uart.Init.OverSampling = UART_OVERSAMPLING_16;
    check(HAL_UART_Init(&uart));
}`

const checkStatus = `// A fast blink signals a failed HAL call.
static void check(HAL_StatusTypeDef status) {
    if (status != HAL_OK) {
        while (1) {
            HAL_GPIO_TogglePin(GPIOB, GPIO_PIN_0);
            HAL_Delay(100);
        }
    }
}`

const sendText = `static void send_text(const char *text) {
    uint16_t len = 0;
    while (text[len]) ++len;
    check(HAL_UART_Transmit(&uart,
          (const uint8_t *)text, len, 100));
}`

const sendNumber = `// Write a signed fixed-point number, e.g. 225000 with
// four decimal places becomes 22.5000.
static void send_number(int value, unsigned places) {
    char text[16];
    if (places > 9) return;
    char *p = text + sizeof text;
    *--p = 0;
    unsigned n = value < 0 ? 0u - (unsigned)value
                           : (unsigned)value;
    for (unsigned i = 0; i < places; ++i) {
        *--p = '0' + n % 10;
        n /= 10;
    }
    if (places) *--p = '.';
    do {
        *--p = '0' + n % 10;
        n /= 10;
    } while (n);
    if (value < 0) *--p = '-';
    send_text(p);
}`

function program(application, output = '') {
  const declarations = [
    'static UART_HandleTypeDef uart;',
    'static void check(HAL_StatusTypeDef status);',
    'static void init_board(void);',
    output && 'static void send_text(const char *text);',
    output === 'number' && 'static void send_number(int value, unsigned places);',
  ]
    .filter(Boolean)
    .join('\n')
  return (
    [
      header,
      declarations,
      application,
      ledSetup,
      serialSetup,
      checkStatus,
      output && sendText,
      output === 'number' && sendNumber,
    ]
      .filter(Boolean)
      .join('\n\n') + '\n'
  )
}

const blink = `${header}

${ledSetup}

int main(void) {
    HAL_Init();
    init_led();

    while (1) {
        HAL_GPIO_TogglePin(GPIOB, GPIO_PIN_0);
        HAL_Delay(500);
    }
}
`

const uart = program(String.raw`int main(void) {
    init_board();
    static const uint8_t on[] = "LED: ON\r\n";
    static const uint8_t off[] = "LED: OFF\r\n";

    while (1) {
        HAL_GPIO_WritePin(GPIOB, GPIO_PIN_0, GPIO_PIN_SET);
        check(HAL_UART_Transmit(&uart, on,
                                sizeof on - 1, 100));
        HAL_Delay(500);

        HAL_GPIO_WritePin(GPIOB, GPIO_PIN_0, GPIO_PIN_RESET);
        check(HAL_UART_Transmit(&uart, off,
                                sizeof off - 1, 100));
        HAL_Delay(500);
    }
}`)

const i2cSetup = `static void init_i2c(void) {
    __HAL_RCC_GPIOB_CLK_ENABLE();
    __HAL_RCC_I2C1_CLK_ENABLE();

    // PB6 SCL and PB7 SDA need pull-ups to 3.3 V.
    GPIO_InitTypeDef pins = {
        .Pin = GPIO_PIN_6 | GPIO_PIN_7,
        .Mode = GPIO_MODE_AF_OD,
        .Pull = GPIO_NOPULL,
        .Speed = GPIO_SPEED_FREQ_HIGH
    };
    HAL_GPIO_Init(GPIOB, &pins);

    bus.Instance = I2C1;
    bus.Init.ClockSpeed = 100000;
    bus.Init.DutyCycle = I2C_DUTYCYCLE_2;
    bus.Init.OwnAddress1 = 0;
    bus.Init.AddressingMode = I2C_ADDRESSINGMODE_7BIT;
    bus.Init.DualAddressMode = I2C_DUALADDRESS_DISABLE;
    bus.Init.OwnAddress2 = 0;
    bus.Init.GeneralCallMode = I2C_GENERALCALL_DISABLE;
    bus.Init.NoStretchMode = I2C_NOSTRETCH_DISABLE;
    check(HAL_I2C_Init(&bus));
}`

const i2c = program(
  String.raw`static I2C_HandleTypeDef bus;
static void init_i2c(void);

int main(void) {
    init_board();
    init_i2c();

    while (1) {
        uint8_t data[2];
        HAL_StatusTypeDef status = HAL_I2C_Mem_Read(
            &bus, 0x48u << 1, 0x00,
            I2C_MEMADD_SIZE_8BIT, data, 2, 100);

        if (status == HAL_OK) {
            // Normal mode: signed 12-bit code in bits 15..4.
            int16_t word = (int16_t)((data[0] << 8) | data[1]);
            int units = word / 16;  // 1 unit = 1/16 degree C
            HAL_GPIO_WritePin(GPIOB, GPIO_PIN_0,
                units >= 30 * 16 ? GPIO_PIN_SET : GPIO_PIN_RESET);

            send_text("TMP102: ");
            send_number(units * 625, 4);
            send_text(" C\r\n");
        } else {
            HAL_GPIO_WritePin(GPIOB, GPIO_PIN_0, GPIO_PIN_RESET);
            send_text("TMP102 read failed\r\n");
        }
        HAL_Delay(500);
    }
}

${i2cSetup}`,
  'number',
)

const spiSetup = `static void init_spi(void) {
    __HAL_RCC_GPIOA_CLK_ENABLE();
    __HAL_RCC_SPI1_CLK_ENABLE();

    // PA4 selects the chip. Keep it high between transfers.
    GPIO_InitTypeDef pin = {
        .Pin = GPIO_PIN_4,
        .Mode = GPIO_MODE_OUTPUT_PP,
        .Pull = GPIO_NOPULL,
        .Speed = GPIO_SPEED_FREQ_HIGH
    };
    HAL_GPIO_WritePin(GPIOA, GPIO_PIN_4, GPIO_PIN_SET);
    HAL_GPIO_Init(GPIOA, &pin);
    pin.Pin = GPIO_PIN_5 | GPIO_PIN_7;  // SCK and MOSI
    pin.Mode = GPIO_MODE_AF_PP;
    HAL_GPIO_Init(GPIOA, &pin);
    pin.Pin = GPIO_PIN_6;              // MISO
    pin.Mode = GPIO_MODE_INPUT;
    HAL_GPIO_Init(GPIOA, &pin);

    spi.Instance = SPI1;
    spi.Init.Mode = SPI_MODE_MASTER;
    spi.Init.Direction = SPI_DIRECTION_2LINES;
    spi.Init.DataSize = SPI_DATASIZE_8BIT;
    spi.Init.CLKPolarity = SPI_POLARITY_LOW;
    spi.Init.CLKPhase = SPI_PHASE_1EDGE;
    spi.Init.NSS = SPI_NSS_SOFT;
    spi.Init.BaudRatePrescaler = SPI_BAUDRATEPRESCALER_16;
    spi.Init.FirstBit = SPI_FIRSTBIT_MSB;
    spi.Init.TIMode = SPI_TIMODE_DISABLE;
    spi.Init.CRCCalculation = SPI_CRCCALCULATION_DISABLE;
    spi.Init.CRCPolynomial = 7;
    check(HAL_SPI_Init(&spi));
}`

const spi = program(
  String.raw`static SPI_HandleTypeDef spi;
static void init_spi(void);

int main(void) {
    init_board();
    init_spi();

    while (1) {
        // Start bit, single-ended channel 0, dummy clocks.
        uint8_t tx[3] = {0x01, 0x80, 0x00};
        uint8_t rx[3];
        HAL_GPIO_WritePin(GPIOA, GPIO_PIN_4, GPIO_PIN_RESET);
        HAL_StatusTypeDef status = HAL_SPI_TransmitReceive(
            &spi, tx, rx, 3, 100);
        HAL_GPIO_WritePin(GPIOA, GPIO_PIN_4, GPIO_PIN_SET);
        check(status);

        int sample = ((rx[1] & 3) << 8) | rx[2];
        HAL_GPIO_WritePin(GPIOB, GPIO_PIN_0,
            sample >= 512 ? GPIO_PIN_SET : GPIO_PIN_RESET);
        send_text("CH0: ");
        send_number(sample, 0);
        send_text("\r\n");
        HAL_Delay(250);
    }
}

${spiSetup}`,
  'number',
)

const copy = program(
  String.raw`static DMA_HandleTypeDef copy;
// Keep both arrays in RAM across transfers. DMA reads one
// and writes the other while the CPU polls for completion.
static volatile uint32_t source[4] = {10, 20, 30, 40};
static volatile uint32_t destination[4];
static void init_dma(void);

int main(void) {
    init_board();
    init_dma();

    while (1) {
        check(HAL_DMA_Start(&copy,
              (uint32_t)source, (uint32_t)destination, 4));
        check(HAL_DMA_PollForTransfer(
              &copy, HAL_DMA_FULL_TRANSFER, 100));

        int ok = 1;
        for (int i = 0; i < 4; ++i) {
            if (source[i] != destination[i]) ok = 0;
        }
        HAL_GPIO_WritePin(GPIOB, GPIO_PIN_0,
            ok ? GPIO_PIN_SET : GPIO_PIN_RESET);
        send_text(ok ? "Copy OK\r\n" : "Mismatch\r\n");
        ++source[0];  // Give the next transfer new data.
        HAL_Delay(500);
    }
}

static void init_dma(void) {
    __HAL_RCC_DMA1_CLK_ENABLE();
    copy.Instance = DMA1_Channel1;
    copy.Init.Direction = DMA_MEMORY_TO_MEMORY;
    // In this direction the peripheral address is the source.
    copy.Init.PeriphInc = DMA_PINC_ENABLE;
    copy.Init.MemInc = DMA_MINC_ENABLE;
    copy.Init.PeriphDataAlignment = DMA_PDATAALIGN_WORD;
    copy.Init.MemDataAlignment = DMA_MDATAALIGN_WORD;
    copy.Init.Mode = DMA_NORMAL;
    copy.Init.Priority = DMA_PRIORITY_LOW;
    check(HAL_DMA_Init(&copy));
}`,
  'text',
)

const uartDma = program(String.raw`static DMA_HandleTypeDef tx_dma;
static volatile uint8_t sent;
static void init_dma(void);

int main(void) {
    init_board();
    init_dma();
    static const uint8_t message[] = "USART1 via DMA\r\n";

    while (1) {
        sent = 0;
        check(HAL_UART_Transmit_DMA(
              &uart, message, sizeof message - 1));

        // Main can do other work while bytes leave PA9.
        HAL_Delay(500);
        if (!sent) check(HAL_TIMEOUT);
    }
}

void DMA1_Channel4_IRQHandler(void) {
    HAL_DMA_IRQHandler(&tx_dma);
}

void USART1_IRQHandler(void) {
    HAL_UART_IRQHandler(&uart);
}

void HAL_UART_TxCpltCallback(UART_HandleTypeDef *port) {
    if (port == &uart) {
        sent = 1;
        HAL_GPIO_TogglePin(GPIOB, GPIO_PIN_0);
    }
}

static void init_dma(void) {
    __HAL_RCC_DMA1_CLK_ENABLE();
    tx_dma.Instance = DMA1_Channel4;
    tx_dma.Init.Direction = DMA_MEMORY_TO_PERIPH;
    tx_dma.Init.PeriphInc = DMA_PINC_DISABLE;
    tx_dma.Init.MemInc = DMA_MINC_ENABLE;
    tx_dma.Init.PeriphDataAlignment = DMA_PDATAALIGN_BYTE;
    tx_dma.Init.MemDataAlignment = DMA_MDATAALIGN_BYTE;
    tx_dma.Init.Mode = DMA_NORMAL;
    tx_dma.Init.Priority = DMA_PRIORITY_LOW;
    check(HAL_DMA_Init(&tx_dma));
    __HAL_LINKDMA(&uart, hdmatx, tx_dma);

    HAL_NVIC_SetPriority(DMA1_Channel4_IRQn, 1, 0);
    HAL_NVIC_EnableIRQ(DMA1_Channel4_IRQn);
    HAL_NVIC_SetPriority(USART1_IRQn, 1, 0);
    HAL_NVIC_EnableIRQ(USART1_IRQn);
}`)

const adcDma = program(
  String.raw`static ADC_HandleTypeDef adc;
static DMA_HandleTypeDef adc_dma;
static volatile uint32_t sample;
static volatile uint8_t ready;
static void init_adc_dma(void);

int main(void) {
    init_board();
    init_adc_dma();

    while (1) {
        ready = 0;
        // HAL takes the buffer address. CPU reads stay volatile.
        check(HAL_ADC_Start_DMA(&adc, (uint32_t *)&sample, 1));
        uint32_t start = HAL_GetTick();
        while (!ready) {
            if (HAL_GetTick() - start > 100) check(HAL_TIMEOUT);
        }
        check(HAL_ADC_Stop_DMA(&adc));

        HAL_GPIO_WritePin(GPIOB, GPIO_PIN_0,
            sample >= 2048 ? GPIO_PIN_SET : GPIO_PIN_RESET);
        send_text("ADC1: ");
        send_number(sample, 0);
        send_text("\r\n");
        HAL_Delay(250);
    }
}

void DMA1_Channel1_IRQHandler(void) {
    HAL_DMA_IRQHandler(&adc_dma);
}

void HAL_ADC_ConvCpltCallback(ADC_HandleTypeDef *unit) {
    if (unit == &adc) ready = 1;
}

static void init_adc_dma(void) {
    __HAL_RCC_GPIOA_CLK_ENABLE();
    __HAL_RCC_DMA1_CLK_ENABLE();
    __HAL_RCC_ADC1_CLK_ENABLE();
    GPIO_InitTypeDef input = {
        .Pin = GPIO_PIN_0,
        .Mode = GPIO_MODE_ANALOG,
        .Pull = GPIO_NOPULL
    };
    HAL_GPIO_Init(GPIOA, &input);

    adc_dma.Instance = DMA1_Channel1;
    adc_dma.Init.Direction = DMA_PERIPH_TO_MEMORY;
    adc_dma.Init.PeriphInc = DMA_PINC_DISABLE;
    adc_dma.Init.MemInc = DMA_MINC_DISABLE;
    adc_dma.Init.PeriphDataAlignment = DMA_PDATAALIGN_HALFWORD;
    adc_dma.Init.MemDataAlignment = DMA_MDATAALIGN_WORD;
    adc_dma.Init.Mode = DMA_NORMAL;
    adc_dma.Init.Priority = DMA_PRIORITY_LOW;
    check(HAL_DMA_Init(&adc_dma));
    __HAL_LINKDMA(&adc, DMA_Handle, adc_dma);
    HAL_NVIC_SetPriority(DMA1_Channel1_IRQn, 1, 0);
    HAL_NVIC_EnableIRQ(DMA1_Channel1_IRQn);

    adc.Instance = ADC1;
    adc.Init.ScanConvMode = ADC_SCAN_DISABLE;
    adc.Init.ContinuousConvMode = DISABLE;
    adc.Init.DiscontinuousConvMode = DISABLE;
    adc.Init.ExternalTrigConv = ADC_SOFTWARE_START;
    adc.Init.DataAlign = ADC_DATAALIGN_RIGHT;
    adc.Init.NbrOfConversion = 1;
    check(HAL_ADC_Init(&adc));

    ADC_ChannelConfTypeDef ch = {
        .Channel = ADC_CHANNEL_0,
        .Rank = ADC_REGULAR_RANK_1,
        .SamplingTime = ADC_SAMPLETIME_55CYCLES_5
    };
    check(HAL_ADC_ConfigChannel(&adc, &ch));
    check(HAL_ADCEx_Calibration_Start(&adc));
}`,
  'number',
)

const dmaSupport = `// Set result to HAL_BUSY before starting each request.
// The callback can run even before the start function returns.
static HAL_StatusTypeDef wait_result(HAL_StatusTypeDef started) {
    if (started != HAL_OK) return started;
    uint32_t begin = HAL_GetTick();
    while (result == HAL_BUSY) {
        if (HAL_GetTick() - begin >= 100u) return HAL_TIMEOUT;
    }
    return result;
}

static void enable_irq(IRQn_Type irq) {
    HAL_NVIC_SetPriority(irq, 1, 0);
    HAL_NVIC_EnableIRQ(irq);
}

static void byte_channel(DMA_HandleTypeDef *dma,
                         DMA_Channel_TypeDef *channel,
                         uint32_t direction, IRQn_Type irq) {
    dma->Instance = channel;
    dma->Init.Direction = direction;
    dma->Init.PeriphInc = DMA_PINC_DISABLE;
    dma->Init.MemInc = DMA_MINC_ENABLE;
    dma->Init.PeriphDataAlignment = DMA_PDATAALIGN_BYTE;
    dma->Init.MemDataAlignment = DMA_MDATAALIGN_BYTE;
    dma->Init.Mode = DMA_NORMAL;
    dma->Init.Priority = DMA_PRIORITY_MEDIUM;
    check(HAL_DMA_Init(dma));
    enable_irq(irq);
}`

const i2cDma = program(
  String.raw`static I2C_HandleTypeDef bus;
static DMA_HandleTypeDef rx_dma;
static volatile uint8_t data[2];
static volatile HAL_StatusTypeDef result;
static HAL_StatusTypeDef wait_result(HAL_StatusTypeDef started);
static void init_i2c(void);
static void init_dma(void);

int main(void) {
    init_board();
    init_i2c();
    init_dma();

    while (1) {
        result = HAL_BUSY;
        HAL_StatusTypeDef started = HAL_I2C_Mem_Read_DMA(
            &bus, 0x48u << 1, 0x00, I2C_MEMADD_SIZE_8BIT,
            (uint8_t *)data, 2);
        HAL_StatusTypeDef status = wait_result(started);
        if (status != HAL_OK) {
            send_text("I2C DMA failed\r\n");
            check(status);  // Halt before reusing the buffer.
        }

        int16_t word = (int16_t)((data[0] << 8) | data[1]);
        int units = word / 16;  // 1 unit = 1/16 degree C
        HAL_GPIO_WritePin(GPIOB, GPIO_PIN_0,
            units >= 30 * 16 ? GPIO_PIN_SET : GPIO_PIN_RESET);
        send_text("I2C DMA: ");
        send_number(units * 625, 4);
        send_text(" C\r\n");
        HAL_Delay(500);
    }
}

void DMA1_Channel7_IRQHandler(void) {
    HAL_DMA_IRQHandler(&rx_dma);
}

void I2C1_ER_IRQHandler(void) {
    HAL_I2C_ER_IRQHandler(&bus);
}

void HAL_I2C_MemRxCpltCallback(I2C_HandleTypeDef *port) {
    if (port == &bus) result = HAL_OK;
}

void HAL_I2C_ErrorCallback(I2C_HandleTypeDef *port) {
    if (port == &bus) result = HAL_ERROR;
}

${dmaSupport}

static void init_dma(void) {
    __HAL_RCC_DMA1_CLK_ENABLE();
    byte_channel(&rx_dma, DMA1_Channel7,
                 DMA_PERIPH_TO_MEMORY, DMA1_Channel7_IRQn);
    __HAL_LINKDMA(&bus, hdmarx, rx_dma);
    enable_irq(I2C1_ER_IRQn);
}

${i2cSetup}`,
  'number',
)

const spiDma = program(
  String.raw`static SPI_HandleTypeDef spi;
static DMA_HandleTypeDef rx_dma, tx_dma;
static const uint8_t command[3] = {0x01, 0x80, 0x00};
static volatile uint8_t reply[3];
static volatile HAL_StatusTypeDef result;
static HAL_StatusTypeDef wait_result(HAL_StatusTypeDef started);
static void init_spi(void);
static void init_dma(void);

int main(void) {
    init_board();
    init_spi();
    init_dma();

    while (1) {
        result = HAL_BUSY;
        HAL_GPIO_WritePin(GPIOA, GPIO_PIN_4, GPIO_PIN_RESET);
        HAL_StatusTypeDef started = HAL_SPI_TransmitReceive_DMA(
            &spi, command, (uint8_t *)reply, 3);
        HAL_StatusTypeDef status = wait_result(started);
        HAL_GPIO_WritePin(GPIOA, GPIO_PIN_4, GPIO_PIN_SET);
        if (status != HAL_OK) {
            send_text("SPI DMA failed\r\n");
            check(status);  // Halt before reusing the buffers.
        }

        // The MCP3008 sends a zero bit before its 10-bit code.
        if (reply[1] & 4u) {
            send_text("Check SPI wiring\r\n");
            HAL_GPIO_WritePin(GPIOB, GPIO_PIN_0, GPIO_PIN_RESET);
        } else {
            int sample = ((reply[1] & 3) << 8) | reply[2];
            HAL_GPIO_WritePin(GPIOB, GPIO_PIN_0,
                sample >= 512 ? GPIO_PIN_SET : GPIO_PIN_RESET);
            send_text("SPI DMA: ");
            send_number(sample, 0);
            send_text("\r\n");
        }
        HAL_Delay(250);
    }
}

void DMA1_Channel2_IRQHandler(void) {
    HAL_DMA_IRQHandler(&rx_dma);
}

void DMA1_Channel3_IRQHandler(void) {
    HAL_DMA_IRQHandler(&tx_dma);
}

void SPI1_IRQHandler(void) {
    HAL_SPI_IRQHandler(&spi);
}

void HAL_SPI_TxRxCpltCallback(SPI_HandleTypeDef *port) {
    if (port == &spi) result = HAL_OK;
}

void HAL_SPI_ErrorCallback(SPI_HandleTypeDef *port) {
    if (port == &spi) result = HAL_ERROR;
}

${dmaSupport}

static void init_dma(void) {
    __HAL_RCC_DMA1_CLK_ENABLE();
    byte_channel(&rx_dma, DMA1_Channel2,
                 DMA_PERIPH_TO_MEMORY, DMA1_Channel2_IRQn);
    byte_channel(&tx_dma, DMA1_Channel3,
                 DMA_MEMORY_TO_PERIPH, DMA1_Channel3_IRQn);
    __HAL_LINKDMA(&spi, hdmarx, rx_dma);
    __HAL_LINKDMA(&spi, hdmatx, tx_dma);
    enable_irq(SPI1_IRQn);
}

${spiSetup}`,
  'number',
)

export const halLessons = [
  {
    id: 'hal-blink',
    title: 'Blink with STM32 HAL',
    topic: 'HAL GPIO',
    minutes: 8,
    sensor: 'none',
    source: blink,
    description:
      'ST’s hardware abstraction layer (HAL) provides C functions for STM32 peripherals. Start with the same PB0 LED as in lesson 1 and learn which settings the driver needs.',
    steps: [
      'Run the program. PB0 changes state every half second. HAL_Init sets up a time base, and the SysTick interrupt advances the millisecond count used by HAL_Delay.',
      'Read init_led in order. Enable the clock for port B, select pin 0, set push-pull output mode and choose the initial LOW level. HAL_GPIO_Init applies the pin configuration.',
      'Change HAL_Delay to 250 ms and run again. Compare the blink rate with the original. The GPIO speed field controls the output driver’s edges, while the delay sets the blink interval.',
      'Choose Export project to keep this main.c with the ST drivers, startup code and Arm GCC Makefile. A physical Blue Pill needs an external LED on PB0 with a series resistor. See the project README for wiring.',
    ],
    challenge: 'Use HAL_GPIO_WritePin to light the LED for 100 ms and turn it off for 900 ms.',
    hint: 'Write GPIO_PIN_SET, then wait 100 ms. Write GPIO_PIN_RESET, then wait 900 ms.',
    question: 'Which operation makes the GPIOB registers accessible?',
    choices: ['Calling HAL_Delay', 'Enabling the GPIOB clock', 'Selecting GPIO_PIN_0'],
    answer: 1,
    explanation:
      'The reset and clock control peripheral gates the clock to each port. Enable that clock before configuring its pins.',
  },
  {
    id: 'hal-uart',
    title: 'Report LED state over UART',
    topic: 'HAL USART1',
    minutes: 10,
    sensor: 'none',
    source: uart,
    description:
      'Send a message from PA9 each time PB0 changes. A HAL handle stores the peripheral address, settings and current driver state.',
    steps: [
      'Run and compare each line in Serial monitor with the red LED. Both change about twice per second.',
      'Find init_board. PA9 uses alternate-function push-pull mode so USART1 can drive it. The UART handle selects 115200 baud, eight data bits, no parity and one stop bit.',
      'Find HAL_UART_Transmit. This blocking call waits for completion or a timeout. The final 100 is a limit in milliseconds. The check function flashes the LED rapidly if a HAL call fails.',
      'Change the message text. sizeof automatically tracks the new array size. Subtracting one leaves out the C string terminator.',
    ],
    challenge: 'Send a one-time startup message before the LED loop begins.',
    hint: 'Define another byte array and transmit it once between init_board and while (1).',
    question: 'What does the length argument of HAL_UART_Transmit count in this configuration?',
    choices: ['Milliseconds', 'Baud', 'Bytes of message data'],
    answer: 2,
    explanation:
      'Each data item is eight bits here. The UART adds the start and stop bits during transmission.',
  },
  {
    id: 'hal-i2c',
    title: 'Read a TMP102 over I²C',
    topic: 'HAL I²C',
    minutes: 14,
    sensor: 'tmp102',
    source: i2c,
    description:
      'Read a digital temperature sensor at 7-bit address 0x48. I²C uses a shared clock on PB6 and a bidirectional data line on PB7.',
    steps: [
      'Run at 22.5 °C. Look for 22.5000 C in Serial monitor. Try 29.9375 °C, 30 °C and a negative value. The alarm starts at 30 °C.',
      'Open Bus trace at 22.5 °C. Find the write of 00 to select the temperature register, then the read of 16 80 in hexadecimal. Compare that pair with the two bytes requested by HAL_I2C_Mem_Read.',
      'In normal mode the top 12 bits hold a signed count. Casting to int16_t preserves the sign. Dividing by 16 removes the low four bits. Each count is 0.0625 °C, or 625 ten-thousandths of a degree.',
      'On a physical TMP102, tie ADD0 to ground for address 0x48. Both open-drain lines need pull-ups to 3.3 V. Check whether the breakout already provides them.',
    ],
    challenge: 'Set a 25.5 °C alarm without using floating-point arithmetic.',
    hint: 'Multiply 25.5 by 16 to convert the threshold to whole sensor counts. Compare units with 408.',
    question:
      'The STM32 HAL takes a 7-bit device address shifted left once. Which value selects address 0x48?',
    choices: ['0x90', '0x48', '0x24'],
    answer: 0,
    explanation:
      'The STM32F1 HAL expects the address in bits 7 through 1. Shifting 0x48 left once gives 0x90. The driver supplies the direction bit.',
  },
  {
    id: 'hal-spi',
    title: 'Sample an MCP3008 over SPI',
    topic: 'HAL SPI',
    minutes: 14,
    sensor: 'mcp3008',
    source: spi,
    description:
      'Use SPI1 to read channel 0 of an external 10-bit ADC. The STM32 sends a command on MOSI and receives data on MISO with the same clock pulses.',
    steps: [
      'Run and compare codes 511 and 512 in Serial monitor. At 512 the red LED turns on. Test the endpoints 0 and 1023.',
      'Follow PA4 through the loop. Pulling chip select LOW starts a transaction. Keep it LOW for all three bytes and release it afterward.',
      'PA5 supplies the clock. PA7 sends the start bit and single-ended channel selection. PA6 returns the sample. The final dummy byte generates clocks for the last eight bits.',
      'Open Bus trace at 512. The received bytes are 00 02 00. Masking rx[1] with 3 retains two bits. Shift them left eight places and combine them with rx[2].',
    ],
    challenge: 'Raise the alarm point to three quarters of the converter range.',
    hint: 'The ADC has 1024 possible codes. Use 3 * 1024 / 4 as the threshold.',
    question: 'If rx[1] is 2 and rx[2] is 5, what sample does the expression produce?',
    choices: ['7', '517', '1023'],
    answer: 1,
    explanation: 'The two high bits contribute 2 × 256. Adding the low byte gives 512 + 5 = 517.',
  },
  {
    id: 'hal-dma',
    title: 'Copy memory with DMA',
    topic: 'HAL DMA',
    minutes: 12,
    sensor: 'none',
    source: copy,
    description:
      'Direct memory access (DMA) moves data between addresses. Here DMA1 channel 1 copies four 32-bit words. The processor waits for completion, then verifies each word.',
    steps: [
      'Run and look for Copy OK and a steady red LED. The source changes after each check, so a stale copy would fail on the next pass.',
      'Open Bus trace. A word here is four bytes. Passing 4 to HAL_DMA_Start transfers four words, or 16 bytes. Compare this with the two alignment fields in init_dma.',
      'Change copy.Init.MemInc to DMA_MINC_DISABLE and run again. Every word now goes to the same destination address. Expect Mismatch and a dark LED. Restore DMA_MINC_ENABLE.',
    ],
    challenge: 'Extend both arrays to six words and verify all six entries on every pass.',
    hint: 'Change both array sizes, initialize the extra source values, and update the DMA transfer count and the verification loop bound together.',
    question: 'What is the role of HAL_DMA_PollForTransfer?',
    choices: [
      'Copy each word using C',
      'Choose the address increment',
      'Wait for DMA completion or a failure',
    ],
    answer: 2,
    explanation:
      'HAL_DMA_Start configures the transfer. Polling observes its status so the program knows when it can inspect the destination.',
  },
  {
    id: 'hal-uart-dma',
    title: 'Transmit with DMA interrupts',
    topic: 'HAL UART DMA',
    minutes: 15,
    sensor: 'none',
    source: uartDma,
    description:
      'Send a buffer in the background. DMA1 channel 4 feeds USART1. Its final byte still needs time to leave the transmitter before the driver can signal completion.',
    steps: [
      'Run and watch each USART1 via DMA message. The red LED toggles in HAL_UART_TxCpltCallback. Main checks the sent flag after half a second.',
      'Find channel 4 in Bus trace. DMA1_Channel4_IRQHandler handles the final buffer transfer. In normal DMA mode the HAL then enables the UART transmission-complete interrupt.',
      'USART1_IRQHandler calls the HAL UART driver. Once the final stop bit has left the transmitter, the driver calls your completion function. Keep that function short.',
      'Compare the message buffer lifetime with blocking UART. The static array stays valid after HAL_UART_Transmit_DMA returns. Keep its contents unchanged until completion.',
    ],
    challenge: 'Make the red LED toggle after every fourth completed message.',
    hint: 'In the callback, set sent for every message. Use a static counter and run HAL_GPIO_TogglePin only when the count is divisible by four.',
    question: 'Why is the USART1 interrupt enabled in addition to the DMA interrupt?',
    choices: [
      'To detect the final bit leaving the UART',
      'To set the baud rate',
      'To initialize the GPIO clock',
    ],
    answer: 0,
    explanation:
      'DMA completion means the last byte reached the peripheral. USART transmission completion confirms the frame has finished on PA9.',
  },
  {
    id: 'hal-adc-dma',
    title: 'Capture ADC samples with DMA',
    topic: 'HAL ADC DMA',
    minutes: 15,
    sensor: 'pot',
    source: adcDma,
    description:
      'Follow a potentiometer reading from PA0 to ADC1, then through DMA1 channel 1 into RAM. Use a completion callback to tell the main loop when it can read the sample.',
    steps: [
      'Run and try 0%, 50% and 100%. The serial readings should be 0, 2048 and 4095. The red LED switches on at code 2048.',
      'Find init_adc_dma. PA0 is an analog input on channel 0. Calibration runs once. Each call to HAL_ADC_Start_DMA requests a single conversion and a one-item transfer.',
      'Open Bus trace and inspect channel 1. The ADC result fits in a 16-bit halfword. DMA stores it in a 32-bit word. Both address increments are disabled because each transfer uses the same register and variable.',
      'Watch how ready changes. The interrupt callback sets it after the transfer. Main checks the flag with a timeout, stops the ADC and reports the result outside the handler.',
    ],
    challenge: 'Light PB0 only when the knob lies in the middle half of its range.',
    hint: 'Use sample >= 1024 && sample < 3072 in the LED condition. Test just below and above each boundary.',
    question: 'What does the final 1 passed to HAL_ADC_Start_DMA specify?',
    choices: ['One millisecond', 'One data item', 'ADC channel 1'],
    answer: 1,
    explanation: 'The length is one transfer. ADC_CHANNEL_0 selects PA0 independently of that length.',
  },
  {
    id: 'hal-i2c-dma',
    title: 'Read temperature with I²C DMA',
    topic: 'HAL I²C DMA',
    minutes: 15,
    sensor: 'tmp102',
    source: i2cDma,
    description:
      'Revisit the digital thermometer on PB6 and PB7. The HAL selects temperature register 0x00, then DMA1 channel 7 transfers two bytes into RAM.',
    steps: [
      'At 22.5 °C, find the register write, two-byte read and channel 7 transfer in Bus trace. Check the temperature in Serial monitor. The LED still turns on at 30 °C.',
      'Find result = HAL_BUSY before HAL_I2C_Mem_Read_DMA. A successful start means the request was accepted. The memory receive callback marks the buffer ready for decoding.',
      'Compare the callback with main. The callback changes a flag, and main waits up to 100 ms before reporting a failure. The static receive buffer stays valid throughout.',
      'Disconnect the sensor and watch for a failed read and fast blink. Reconnect it and choose Restart board. The failure path stops new requests to protect the buffer.',
    ],
    challenge:
      'Make a frost alarm. Turn the LED on at or below −0.5 °C. Test −0.5625, −0.5 and −0.4375 °C.',
    hint: 'Each count is one sixteenth of a degree. Compare the signed value units with −8 using <=.',
    question: 'Why set the busy flag before starting the DMA request?',
    choices: [
      'To select the I²C address',
      'To enable the DMA clock',
      'To preserve a fast completion signal',
    ],
    answer: 2,
    explanation:
      'A short transfer can finish before the start function returns. Setting the flag afterward could overwrite the successful callback and cause a timeout.',
  },
  {
    id: 'hal-spi-dma',
    title: 'Exchange bytes with SPI DMA',
    topic: 'HAL SPI DMA',
    minutes: 16,
    sensor: 'mcp3008',
    source: spiDma,
    description:
      'SPI clocks a byte in while sending a byte out. Use two DMA channels to send the three-byte converter command and collect the reply on the same clock edges.',
    steps: [
      'Set channel 0 to 512 and run. Look in Bus trace for SPI1 plus DMA1 channels 2 and 3. Each channel transfers three bytes. The sample is in the last ten bits of the reply.',
      'Trace the two DMA handles. Channel 3 reads the command and feeds SPI1. Channel 2 copies each incoming byte to the static reply buffer.',
      'Find the PA4 writes around the transfer. Chip select stays LOW until completion or failure. The wait has a 100 ms timeout. Main raises PA4 before interpreting the reply.',
      'Disconnect the converter. The simulated idle line returns all ones. The converter should send a zero before its data, so this response triggers a wiring warning. Reconnect and verify that a real code of 1023 still works.',
    ],
    challenge:
      'Display the sample as a rounded percentage while keeping the LED threshold at raw code 512.',
    hint: 'Pass (sample * 100 + 511) / 1023 to send_number with zero decimal places. Add a percent sign to the line ending.',
    question: 'What should release chip select during a successful transaction?',
    choices: [
      'The completed transmit and receive exchange',
      'The call that starts DMA',
      'The first transmitted byte',
    ],
    answer: 0,
    explanation:
      'The ADC needs the entire frame. The HAL exchange callback signals that the reply is ready, so main can end the transaction and decode the sample.',
  },
]
