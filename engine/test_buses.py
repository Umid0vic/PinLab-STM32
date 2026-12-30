"""Integration checks against the same compiled STM32 HAL used by the editor."""
import unittest

from engine import Machine

COMMON = r'''
#include "stm32f1xx_hal.h"

static DMA_HandleTypeDef tx, rx;
static volatile unsigned complete;

static void dma_init(DMA_HandleTypeDef *handle, DMA_Channel_TypeDef *channel,
                     uint32_t direction, IRQn_Type irq) {
    __HAL_RCC_DMA1_CLK_ENABLE();
    handle->Instance = channel;
    handle->Init.Direction = direction;
    handle->Init.PeriphInc = DMA_PINC_DISABLE;
    handle->Init.MemInc = DMA_MINC_ENABLE;
    handle->Init.PeriphDataAlignment = DMA_PDATAALIGN_BYTE;
    handle->Init.MemDataAlignment = DMA_MDATAALIGN_BYTE;
    handle->Init.Mode = DMA_NORMAL;
    handle->Init.Priority = DMA_PRIORITY_MEDIUM;
    HAL_DMA_Init(handle);
    HAL_NVIC_SetPriority(irq, 1, 0);
    HAL_NVIC_EnableIRQ(irq);
}
'''

SPI_DMA = COMMON + r'''
static SPI_HandleTypeDef spi;
void DMA1_Channel2_IRQHandler(void) { HAL_DMA_IRQHandler(&rx); }
void DMA1_Channel3_IRQHandler(void) { HAL_DMA_IRQHandler(&tx); }
void HAL_SPI_TxRxCpltCallback(SPI_HandleTypeDef *h) {
    if (h == &spi) complete++;
}

int main(void) {
    HAL_Init();
    __HAL_RCC_SPI1_CLK_ENABLE();
    __HAL_RCC_GPIOA_CLK_ENABLE();
    GPIO_InitTypeDef gpio = {
        .Pin = GPIO_PIN_4, .Mode = GPIO_MODE_OUTPUT_PP, .Speed = GPIO_SPEED_FREQ_HIGH
    };
    HAL_GPIO_WritePin(GPIOA, GPIO_PIN_4, GPIO_PIN_SET);
    HAL_GPIO_Init(GPIOA, &gpio);
    gpio.Pin = GPIO_PIN_5 | GPIO_PIN_7;
    gpio.Mode = GPIO_MODE_AF_PP;
    HAL_GPIO_Init(GPIOA, &gpio);
    gpio.Pin = GPIO_PIN_6;
    gpio.Mode = GPIO_MODE_INPUT;
    HAL_GPIO_Init(GPIOA, &gpio);

    spi.Instance = SPI1;
    spi.Init.Mode = SPI_MODE_MASTER;
    spi.Init.Direction = SPI_DIRECTION_2LINES;
    spi.Init.DataSize = SPI_DATASIZE_8BIT;
    spi.Init.NSS = SPI_NSS_SOFT;
    spi.Init.BaudRatePrescaler = SPI_BAUDRATEPRESCALER_8;
    spi.Init.CRCPolynomial = 7;

    dma_init(&rx, DMA1_Channel2, DMA_PERIPH_TO_MEMORY, DMA1_Channel2_IRQn);
    dma_init(&tx, DMA1_Channel3, DMA_MEMORY_TO_PERIPH, DMA1_Channel3_IRQn);
    __HAL_LINKDMA(&spi, hdmarx, rx);
    __HAL_LINKDMA(&spi, hdmatx, tx);
    if (HAL_SPI_Init(&spi) != HAL_OK) return 1;
    __HAL_RCC_GPIOB_CLK_ENABLE();
    for (unsigned i = 1; i <= 2; i++) {
        uint8_t send[] = {1, 0x80, 0};
        uint8_t data[3] = {0};
        HAL_GPIO_WritePin(GPIOA, GPIO_PIN_4, GPIO_PIN_RESET);
        if (HAL_SPI_TransmitReceive_DMA(&spi, send, data, 3) != HAL_OK) return 2;
        while (complete < i) {}
        HAL_GPIO_WritePin(GPIOA, GPIO_PIN_4, GPIO_PIN_SET);
        GPIOB->ODR = (data[1] << 8) | data[2];
        HAL_Delay(20);
    }
    return 0;
}
'''

I2C_DMA = COMMON + r'''
static I2C_HandleTypeDef i2c;
void DMA1_Channel7_IRQHandler(void) { HAL_DMA_IRQHandler(&rx); }
void DMA1_Channel6_IRQHandler(void) { HAL_DMA_IRQHandler(&tx); }
void I2C1_EV_IRQHandler(void) { HAL_I2C_EV_IRQHandler(&i2c); }
void HAL_I2C_MemTxCpltCallback(I2C_HandleTypeDef *h) {
    if (h == &i2c) complete++;
}
void HAL_I2C_MemRxCpltCallback(I2C_HandleTypeDef *h) {
    if (h == &i2c) complete++;
}

int main(void) {
    HAL_Init();
    __HAL_RCC_I2C1_CLK_ENABLE();
    __HAL_RCC_GPIOB_CLK_ENABLE();
    GPIO_InitTypeDef gpio = {
        .Pin = GPIO_PIN_6 | GPIO_PIN_7,
        .Mode = GPIO_MODE_AF_OD, .Speed = GPIO_SPEED_FREQ_HIGH
    };
    HAL_GPIO_Init(GPIOB, &gpio);
    i2c.Instance = I2C1;
    i2c.Init.ClockSpeed = 100000;
    i2c.Init.DutyCycle = I2C_DUTYCYCLE_2;
    i2c.Init.AddressingMode = I2C_ADDRESSINGMODE_7BIT;
    dma_init(&rx, DMA1_Channel7, DMA_PERIPH_TO_MEMORY, DMA1_Channel7_IRQn);
    __HAL_LINKDMA(&i2c, hdmarx, rx);
    dma_init(&tx, DMA1_Channel6, DMA_MEMORY_TO_PERIPH, DMA1_Channel6_IRQn);
    __HAL_LINKDMA(&i2c, hdmatx, tx);
    HAL_NVIC_EnableIRQ(I2C1_EV_IRQn);
    if (HAL_I2C_Init(&i2c) != HAL_OK) return 1;
    for (unsigned i = 1; i <= 2; i++) {
        uint8_t data[2] = {0};
        if (HAL_I2C_Mem_Read_DMA(&i2c, 0x48 << 1, 0, I2C_MEMADD_SIZE_8BIT,
                                 data, 2) != HAL_OK) return 2;
        while (complete < i) {}
        GPIOB->ODR = (data[0] << 8) | data[1];
        HAL_Delay(20);
    }
    uint8_t threshold[] = {0x32, 0xC0}, readback[2];
    if (HAL_I2C_Mem_Write_DMA(&i2c, 0x48 << 1, 2, I2C_MEMADD_SIZE_8BIT,
                              threshold, 2) != HAL_OK) return 3;
    while (complete < 3) {}
    if (HAL_I2C_Mem_Read(&i2c, 0x48 << 1, 2, I2C_MEMADD_SIZE_8BIT,
                          readback, 2, 20) != HAL_OK) return 4;
    __HAL_RCC_GPIOC_CLK_ENABLE();
    GPIOC->ODR = (readback[0] << 8) | readback[1];
    return 0;
}
'''


class BusTests(unittest.TestCase):
    def test_hal_tick_and_return(self):
        machine = Machine('''#include "stm32f1xx_hal.h"
int main(void) {
    HAL_Init();
    HAL_Delay(50);
    return 0;
}''')
        state = machine.tick(10, {})
        self.assertEqual(state['apb']['SysTick_LOAD'], 7999)
        self.assertEqual(state['line'], 4)
        self.assertFalse(state['stopped'])
        state = machine.tick(100, {})
        self.assertTrue(state['stopped'])
        self.assertFalse(state['error'])
        self.assertTrue(50 <= state['time'] <= 52)

    def test_spi_dma(self):
        machine = Machine(SPI_DMA)
        first = machine.tick(10, {'mcp3008': 755})
        self.assertEqual(first['apb']['GPIOB_ODR'], 755, first)
        self.assertEqual(sorted(msg['bus'] for msg in first['bus']), ['DMA1', 'DMA1', 'SPI1'])
        self.assertFalse(first['stopped'])
        second = machine.tick(80, {'mcp3008': 32})
        self.assertEqual(second['apb']['GPIOB_ODR'], 32, second)
        self.assertTrue(second['stopped'])
        self.assertFalse(second['error'])
        self.assertEqual(machine.tick(0, {})['bus'], [])

    def test_receive_dma(self):
        machine = Machine(COMMON + r"""
static UART_HandleTypeDef uart;
void DMA1_Channel5_IRQHandler(void) { HAL_DMA_IRQHandler(&rx); }
void HAL_UART_RxCpltCallback(UART_HandleTypeDef *h) {
    if (h == &uart) complete++;
}

int main(void) {
    HAL_Init();
    __HAL_RCC_USART1_CLK_ENABLE();
    __HAL_RCC_GPIOA_CLK_ENABLE();
    GPIO_InitTypeDef gpio = {
        .Pin = GPIO_PIN_9, .Mode = GPIO_MODE_AF_PP, .Speed = GPIO_SPEED_FREQ_HIGH
    };
    HAL_GPIO_Init(GPIOA, &gpio);
    gpio.Pin = GPIO_PIN_10;
    gpio.Mode = GPIO_MODE_INPUT;
    HAL_GPIO_Init(GPIOA, &gpio);
    uart.Instance = USART1;
    uart.Init.BaudRate = 115200;
    uart.Init.Mode = UART_MODE_TX_RX;
    dma_init(&rx, DMA1_Channel5, DMA_PERIPH_TO_MEMORY, DMA1_Channel5_IRQn);
    __HAL_LINKDMA(&uart, hdmarx, rx);
    if (HAL_UART_Init(&uart) != HAL_OK) return 1;
    uint8_t bytes[4];
    if (HAL_UART_Receive_DMA(&uart, bytes, 4) != HAL_OK) return 2;
    while (!complete) {}
    HAL_UART_Transmit(&uart, bytes, 4, 10);
    return 0;
}
""")
        self.assertEqual(machine.tick(5, {})['apb']['DMA1_CNDTR5'], 4)
        self.assertEqual(machine.tick(5, {'rx': 'Te'})['apb']['DMA1_CNDTR5'], 2)
        response = machine.tick(5, {'rx': 'st'})
        self.assertEqual(response['serial'], 'Test')
        self.assertTrue(response['stopped'])
        self.assertFalse(response['error'])

    def test_invalid_dma_address(self):
        machine = Machine(COMMON + r"""
int main(void) {
    HAL_Init();
    __HAL_RCC_DMA1_CLK_ENABLE();
    DMA1_Channel1->CPAR = 0x08000000;
    DMA1_Channel1->CMAR = 0x40000000;
    DMA1_Channel1->CNDTR = 4;
    DMA1_Channel1->CCR = DMA_CCR_EN | DMA_CCR_MEM2MEM;
    while (!(DMA1->ISR & DMA_ISR_TEIF1)) {}
    return 0;
}
""")
        state = machine.tick(10, {})
        self.assertTrue(state['stopped'])
        self.assertFalse(state['error'])
        self.assertEqual(state['apb']['DMA1_ISR'], 9)
        self.assertIn('outside SRAM', state['bus'][0]['detail'])

    def test_spi_disconnected(self):
        machine = Machine(SPI_DMA)
        state = machine.tick(10, {})
        self.assertEqual(state['apb']['GPIOB_ODR'], 65535)
        self.assertIn('disconnected', state['bus'][0]['detail'])

    def test_i2c_dma(self):
        machine = Machine(I2C_DMA)
        first = machine.tick(10, {'tmp102': -8.125})
        self.assertEqual(first['apb']['GPIOB_ODR'], 0xf7e0, first)
        self.assertEqual([msg['bus'] for msg in first['bus']], ['I2C1', 'I2C1', 'DMA1'])
        self.assertFalse(first['stopped'])
        second = machine.tick(80, {'tmp102': 23.5})
        self.assertEqual(second['apb']['GPIOB_ODR'], 0x1780, second)
        self.assertEqual(second['apb']['GPIOC_ODR'], 0x32C0, second)
        self.assertTrue(second['stopped'])
        self.assertFalse(second['error'])


if __name__ == '__main__':
    unittest.main()
