#include "stm32f1xx_hal.h"

static UART_HandleTypeDef uart;
static void check(HAL_StatusTypeDef status);
static void init_board(void);
static void send_text(const char *text);
static void send_number(int value, unsigned places);

static SPI_HandleTypeDef spi;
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

// Set result to HAL_BUSY before starting each request.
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
}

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

static void init_spi(void) {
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
}

static void init_led(void) {
    __HAL_RCC_GPIOB_CLK_ENABLE();
    GPIO_InitTypeDef led = {
        .Pin = GPIO_PIN_0,
        .Mode = GPIO_MODE_OUTPUT_PP,
        .Pull = GPIO_NOPULL,
        .Speed = GPIO_SPEED_FREQ_LOW
    };
    HAL_GPIO_WritePin(GPIOB, GPIO_PIN_0, GPIO_PIN_RESET);
    HAL_GPIO_Init(GPIOB, &led);
}

// 8 MHz HSI at reset. USART1 TX on PA9.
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
}

// A fast blink signals a failed HAL call.
static void check(HAL_StatusTypeDef status) {
    if (status != HAL_OK) {
        while (1) {
            HAL_GPIO_TogglePin(GPIOB, GPIO_PIN_0);
            HAL_Delay(100);
        }
    }
}

static void send_text(const char *text) {
    uint16_t len = 0;
    while (text[len]) ++len;
    check(HAL_UART_Transmit(&uart,
          (const uint8_t *)text, len, 100));
}

// Write a signed fixed-point number, e.g. 225000 with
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
}
