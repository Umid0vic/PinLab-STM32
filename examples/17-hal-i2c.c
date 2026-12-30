#include "stm32f1xx_hal.h"

static UART_HandleTypeDef uart;
static void check(HAL_StatusTypeDef status);
static void init_board(void);
static void send_text(const char *text);
static void send_number(int value, unsigned places);

static I2C_HandleTypeDef bus;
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
