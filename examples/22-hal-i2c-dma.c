#include "stm32f1xx_hal.h"

static UART_HandleTypeDef uart;
static void check(HAL_StatusTypeDef status);
static void init_board(void);
static void send_text(const char *text);
static void send_number(int value, unsigned places);

static I2C_HandleTypeDef bus;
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
    byte_channel(&rx_dma, DMA1_Channel7,
                 DMA_PERIPH_TO_MEMORY, DMA1_Channel7_IRQn);
    __HAL_LINKDMA(&bus, hdmarx, rx_dma);
    enable_irq(I2C1_ER_IRQn);
}

static void init_i2c(void) {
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
