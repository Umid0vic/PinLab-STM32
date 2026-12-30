"""CubeMX-style multi-source builds, clock changes and binary startup."""
import tempfile
import unittest
from io import BytesIO
from pathlib import Path
from struct import pack

from elftools.elf.elffile import ELFFile

from engine import Machine, BuildError
from engine.compiler import compile_firmware, validate_project


APP = '''#include "main.h"
#include "gpio.h"

void SystemClock_Config(void);
int main(void)
{
    HAL_Init();
    SystemClock_Config();
    MX_GPIO_Init();
    while (1)
    {
        HAL_GPIO_TogglePin(LED_GPIO_Port, LED_Pin);
        HAL_Delay(50);
    }
}

void SystemClock_Config(void)
{
    RCC_OscInitTypeDef RCC_OscInitStruct = {0};
    RCC_ClkInitTypeDef RCC_ClkInitStruct = {0};
    RCC_OscInitStruct.OscillatorType = RCC_OSCILLATORTYPE_HSE;
    RCC_OscInitStruct.HSEState = RCC_HSE_ON;
    RCC_OscInitStruct.HSEPredivValue = RCC_HSE_PREDIV_DIV1;
    RCC_OscInitStruct.HSIState = RCC_HSI_ON;
    RCC_OscInitStruct.PLL.PLLState = RCC_PLL_ON;
    RCC_OscInitStruct.PLL.PLLSource = RCC_PLLSOURCE_HSE;
    RCC_OscInitStruct.PLL.PLLMUL = RCC_PLL_MUL9;
    if (HAL_RCC_OscConfig(&RCC_OscInitStruct) != HAL_OK)
        Error_Handler();
    RCC_ClkInitStruct.ClockType = RCC_CLOCKTYPE_HCLK | RCC_CLOCKTYPE_SYSCLK
                              | RCC_CLOCKTYPE_PCLK1 | RCC_CLOCKTYPE_PCLK2;
    RCC_ClkInitStruct.SYSCLKSource = RCC_SYSCLKSOURCE_PLLCLK;
    RCC_ClkInitStruct.AHBCLKDivider = RCC_SYSCLK_DIV1;
    RCC_ClkInitStruct.APB1CLKDivider = RCC_HCLK_DIV2;
    RCC_ClkInitStruct.APB2CLKDivider = RCC_HCLK_DIV1;
    if (HAL_RCC_ClockConfig(&RCC_ClkInitStruct, FLASH_LATENCY_2) != HAL_OK)
        Error_Handler();
}
void Error_Handler(void)
{
    __disable_irq();
    while (1) {}
}
'''
FILES = {
    'Core/Inc/main.h': '''#ifndef __MAIN_H
#define __MAIN_H
#include "stm32f1xx_hal.h"
void Error_Handler(void);
#define LED_Pin GPIO_PIN_0
#define LED_GPIO_Port GPIOB
#endif
''',
    'Core/Inc/gpio.h': '''#ifndef __GPIO_H__
#define __GPIO_H__
#include "main.h"
void MX_GPIO_Init(void);
#endif
''',
    'Core/Src/gpio.c': '''#include "gpio.h"
void MX_GPIO_Init(void)
{
    GPIO_InitTypeDef GPIO_InitStruct = {0};
    __HAL_RCC_GPIOB_CLK_ENABLE();
    HAL_GPIO_WritePin(LED_GPIO_Port, LED_Pin, GPIO_PIN_RESET);
    GPIO_InitStruct.Pin = LED_Pin;
    GPIO_InitStruct.Mode = GPIO_MODE_OUTPUT_PP;
    GPIO_InitStruct.Pull = GPIO_NOPULL;
    GPIO_InitStruct.Speed = GPIO_SPEED_FREQ_LOW;
    HAL_GPIO_Init(LED_GPIO_Port, &GPIO_InitStruct);
}
''',
    'Core/Inc/stm32f1xx_it.h': '#pragma once\nvoid SysTick_Handler(void);',
    'Core/Src/stm32f1xx_it.c': '''#include "main.h"
#include "stm32f1xx_it.h"
void SysTick_Handler(void) { HAL_IncTick(); }
''',
    'Core/Src/stm32f1xx_hal_msp.c': '''#include "../Inc/main.h"
void HAL_MspInit(void) {
    __HAL_RCC_AFIO_CLK_ENABLE();
    __HAL_RCC_PWR_CLK_ENABLE();
    __HAL_AFIO_REMAP_SWJ_NOJTAG();
}
''',
}


def flash_image(elf):
    image = bytearray(b'\xff' * 65536)
    for segment in ELFFile(BytesIO(elf)).iter_segments(type='PT_LOAD'):
        if segment['p_filesz']:
            start = segment['p_paddr'] - 0x08000000
            image[start:start + segment['p_filesz']] = segment.data()
    return bytes(image)


class CubeBuildTests(unittest.TestCase):
    def assert_blink(self, machine, hz):
        initial = machine.tick(5, {})
        self.assertEqual(initial['clockHz'], hz, initial)
        self.assertEqual(initial['apb']['SysTick_LOAD'], hz // 1000 - 1)
        self.assertEqual(initial['pins']['PB0'], 1, initial)
        self.assertTrue(initial['apb']['RCC_APB1ENR'] & (1 << 28))  # HAL_MspInit
        self.assertEqual(machine.tick(50, {})['pins']['PB0'], 0)
        self.assertEqual(machine.tick(50, {})['pins']['PB0'], 1)

    def test_cube_72mhz(self):
        machine = Machine(APP, FILES)
        self.assert_blink(machine, 72_000_000)
        self.assertEqual(machine.board.clocks.pclk1, 36_000_000)
        self.assertEqual(machine.board.clocks.tim3, 72_000_000)
        self.assertEqual(machine.tick(0, {})['apb']['FLASH_ACR'] & 7, 2)
        binary = Machine.from_binary(flash_image(machine.elf))
        self.assertEqual(binary.tick(0, {})['clockHz'], 8_000_000)
        self.assert_blink(binary, 72_000_000)
        self.assertEqual(binary.tick(0, {})['line'], 0)

    def test_hsi_pll_64mhz(self):
        source = APP.replace('RCC_OSCILLATORTYPE_HSE', 'RCC_OSCILLATORTYPE_HSI')
        source = source.replace('RCC_PLLSOURCE_HSE', 'RCC_PLLSOURCE_HSI_DIV2')
        source = source.replace('RCC_PLL_MUL9', 'RCC_PLL_MUL16')
        self.assert_blink(Machine(source, FILES), 64_000_000)

    def test_untrusted_include_and_assembly_cannot_open_files(self):
        with tempfile.TemporaryDirectory() as path:
            marker = Path(path) / 'marker.h'
            marker.write_text('#define MARKER 1\n')
            for code in (
                f'#define NAME "{marker}"\n#include NAME\nint x=MARKER;',
                rf'asm(".incbin \"{marker}\"");',
            ):
                with self.subTest(code=code), self.assertRaisesRegex(BuildError, 'not found|Could not find'):
                    compile_firmware('int main(void) {return 0;}', {'Core/Src/extra.c': code})

    def test_invalid_project(self):
        for files in (
            {'../bad.h': ''}, {'/absolute.h': ''}, {'dir/../x.c': ''}, {'a\n"b.h': ''},
            {'Core/Src/main.c': ''}, {'stm32f1xx_hal.h': ''}, {'Core/Inc/lab.h': ''},
            {'Core/Src/gpio.c': 'x' * 131073}, {f'{i}.h': '' for i in range(64)},
            {f'{i}.c': '' for i in range(24)}, {f'{i}.h': 'x' * 131072 for i in range(5)},
        ):
            with self.subTest(paths=list(files)), self.assertRaises(BuildError):
                validate_project(APP, files)

    def test_recursive_and_repeated_includes(self):
        for headers in (
            {'a.h': '#include "b.h"', 'b.h': '#include "a.h"'},
            {'a.h': '#include "b.h"\n' * 256, 'b.h': 'unsigned int x;'},
            {'a.h': '#include "b.h"\n' * 20, 'b.h': ' ' * 120000},
        ):
            with self.subTest(paths=list(headers)), self.assertRaisesRegex(
                    BuildError, 'recursive|repeated|expanded headers'):
                compile_firmware('#include "a.h"\nint main(void) {return 0;}', headers)

    def test_bad_image(self):
        for image in (
            b'', b'\x00' * 65537, pack('<IIH', 0x70000000, 0x08000009, 0xe7fe),
            pack('<IIH', 0x20005000, 0x08000008, 0xe7fe),
            pack('<IIH', 0x20005000, 0x0800000b, 0xe7fe),
        ):
            with self.assertRaises(BuildError):
                Machine.from_binary(image)

    def test_raw_step_and_svc(self):
        image = pack('<IIHH', 0x20005000, 0x08000009, 0x201c, 0xdf01)
        machine = Machine.from_binary(image)
        self.assertTrue(machine.tick(0, {})['asm'].startswith('movs'))
        state = machine.tick(-1, {})
        self.assertEqual(state['registers']['r0'], 28)
        self.assertEqual(state['registers']['pc'], 0x0800000a)
        self.assertIn('SVC', machine.tick(10, {})['error'])


if __name__ == '__main__':
    unittest.main()
