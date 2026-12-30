"""Manual connections exercised through the board request model and ARM firmware."""
import unittest

from pydantic import ValidationError

from engine import Machine
from server import Input, Tick


def lab(body):
    return Machine('#include "lab.h"\nint main(void) {\n' + body + '\nreturn 0;\n}')


class WiringTests(unittest.TestCase):
    def test_patch_validation(self):
        names = [f'P{p}{n}' for p in 'AB' for n in range(16)] + ['PC13', 'PC14', 'PC15']
        patches = {name: 4095 if i % 2 else 0 for i, name in enumerate(names)}
        request = Tick(ms=0, inputs={'patches': patches})
        self.assertEqual(request.inputs.model_dump()['patches'], patches)
        self.assertIsNone(Input().patches)
        self.assertIsNone(Input(patches=None).patches)
        self.assertEqual(Input(patches={}).patches, {})
        for name in ('PA', 'PA00', 'PA16', 'PB16', 'PC0', 'PC12', 'PC16', 'PD0', 'pa1', 'PA2 ', 'GND'):
            with self.subTest(pin=name), self.assertRaises(ValidationError):
                Input(patches={name: 1})
        for bad in (-1, 4096, None, '2048', True, 12.5):
            with self.subTest(voltage=bad), self.assertRaises(ValidationError):
                Input(patches={'PA0': bad})

    def test_all_adc_channels_and_live_rewire(self):
        machine = lab('''
            serialBegin(115200);
            unsigned pins[] = {PA0, PA1, PA2, PA3, PA4, PA5, PA6, PA7, PB0, PB1, PA8, PB2};
            for (int pass = 0; pass < 4; ++pass) {
                for (int i = 0; i < 12; ++i) {
                    serialPrintInt(analogRead(pins[i]));
                    serialWrite(' ');
                }
                delay(10);
            }
        ''')
        legacy = {'adc': 100, 'button': True, 'motion': True, 'adc3': 400}
        all_adc = {f'PA{i}': i + 1 for i in range(8)} | {'PB0': 2048, 'PB1': 4095}
        for ms, patches, expected in (
            (5, all_adc, '1 2 3 4 5 6 7 8 2048 4095 -1 -1 '),
            (10, {'PA7': 4095}, '0 0 0 0 0 0 0 4095 0 0 -1 -1 '),
            (10, {}, '0 0 0 0 0 0 0 0 0 0 -1 -1 '),
            (10, None, '100 4095 4095 400 0 0 0 0 0 0 -1 -1 '),
        ):
            with self.subTest(patches=patches):
                state = machine.tick(ms, Input(**legacy, patches=patches).model_dump())
                self.assertFalse(state['error'])
                self.assertEqual(state['serial'], expected)

    def test_gpio_threshold_pull_and_disconnect(self):
        machine = lab('''
            serialBegin(9600);
            pinMode(PA1, INPUT_PULLUP);
            pinMode(PA15, INPUT_PULLDOWN);
            pinMode(PB7, INPUT_PULLUP);
            pinMode(PB12, INPUT);
            pinMode(PC14, INPUT_PULLUP);
            for (int i = 0; i < 3; ++i) {
                serialPrintInt(digitalRead(PA1));
                serialPrintInt(digitalRead(PA15));
                serialPrintInt(digitalRead(PB7));
                serialPrintInt(digitalRead(PB12));
                serialPrintInt(digitalRead(PC14));
                delay(10);
            }
        ''')
        first = machine.tick(5, {'patches': {
            'PA1': 0, 'PA15': 2048, 'PB7': 2047, 'PB12': 4095, 'PC14': 0,
        }})
        self.assertEqual(first['serial'], '01010')
        self.assertEqual(first['apb']['GPIOA_IDR'], (1 << 15) | (1 << 9))  # PA9 is idle TX.
        self.assertEqual(first['apb']['GPIOB_IDR'], 1 << 12)
        # Releasing the low drivers allows the internal pull-ups to take over.
        self.assertEqual(machine.tick(10, {'patches': {}})['serial'], '10101')
        # Legacy button and echo inputs are always driven when patches is omitted.
        self.assertEqual(machine.tick(10, {})['serial'], '00001')

    def test_output_priority_and_analog_buffer_disconnect(self):
        machine = lab('''
            serialBegin(9600);
            pinMode(PB14, OUTPUT);
            digitalWrite(PB14, HIGH);
            pinMode(PC13, OUTPUT);
            digitalWrite(PC13, LOW);
            serialPrintInt(analogRead(PB0));
            serialWrite(' ');
            serialPrintInt(digitalRead(PB0));
            serialPrintInt(digitalRead(PB14));
            serialPrintInt(digitalRead(PC13));
        ''')
        state = machine.tick(10, {'patches': {'PB0': 3000, 'PB14': 0, 'PC13': 4095}})
        self.assertEqual(state['serial'], '3000 010')
        self.assertEqual(state['pins']['PB0'], 1)
        self.assertEqual(state['pins']['PB14'], 1)
        self.assertEqual(state['pins']['PC13'], 0)
        self.assertEqual(state['apb']['GPIOB_IDR'], 1 << 14)

    def test_distance_owns_echo_only_while_attached(self):
        machine = lab('''
            serialBegin(115200);
            serialPrintInt(distanceCm());
            pinMode(PB7, INPUT_PULLUP);
            delay(10);
            serialPrintInt(digitalRead(PB7));
        ''')
        state = machine.tick(6, {'patches': {'PB7': 4095}, 'distance': 50})
        self.assertEqual(state['serial'], '50')
        self.assertEqual(state['pins']['PB7'], 0)
        self.assertEqual(machine.tick(10, {'patches': {}})['serial'], '1')

    def test_hal_reads_adc_channel_9_on_pb1(self):
        machine = Machine('''
#include "stm32f1xx_hal.h"

int main(void) {
    HAL_Init();
    __HAL_RCC_GPIOB_CLK_ENABLE();
    __HAL_RCC_ADC1_CLK_ENABLE();
    GPIO_InitTypeDef gpio = {.Pin = GPIO_PIN_1, .Mode = GPIO_MODE_ANALOG};
    HAL_GPIO_Init(GPIOB, &gpio);
    ADC_HandleTypeDef adc = {.Instance = ADC1};
    adc.Init.ExternalTrigConv = ADC_SOFTWARE_START;
    adc.Init.NbrOfConversion = 1;
    HAL_ADC_Init(&adc);
    ADC_ChannelConfTypeDef ch = {
        .Channel = ADC_CHANNEL_9, .Rank = ADC_REGULAR_RANK_1,
        .SamplingTime = ADC_SAMPLETIME_55CYCLES_5
    };
    HAL_ADC_ConfigChannel(&adc, &ch);
    HAL_ADC_Start(&adc);
    if (HAL_ADC_PollForConversion(&adc, 10) == HAL_OK)
        GPIOB->ODR = HAL_ADC_GetValue(&adc);
    return 0;
}''')
        state = machine.tick(50, {'patches': {'PA0': 42, 'PB0': 123, 'PB1': 3097}})
        self.assertTrue(state['stopped'])
        self.assertFalse(state['error'])
        self.assertEqual(state['apb']['GPIOB_ODR'], 3097)


if __name__ == '__main__':
    unittest.main()
