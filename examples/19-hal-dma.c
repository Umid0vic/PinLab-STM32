#include "stm32f1xx_hal.h"

static UART_HandleTypeDef uart;
static void check(HAL_StatusTypeDef status);
static void init_board(void);
static void send_text(const char *text);

static DMA_HandleTypeDef copy;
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
