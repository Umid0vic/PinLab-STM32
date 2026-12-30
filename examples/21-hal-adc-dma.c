#include "stm32f1xx_hal.h"

static UART_HandleTypeDef uart;
static void check(HAL_StatusTypeDef status);
static void init_board(void);
static void send_text(const char *text);
static void send_number(int value, unsigned places);

static ADC_HandleTypeDef adc;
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
