"""Engine-level checks independent of the web curriculum."""
import tempfile
import unittest
from pathlib import Path

from engine import Machine, BuildError


def program(body, prelude=''):
    return Machine(f'#include "lab.h"\n{prelude}\nint main(void) {{\n{body}\nreturn 0;\n}}')


class EngineTests(unittest.TestCase):
    def test_build_errors_report_source_location(self):
        with self.assertRaisesRegex(BuildError, r'main.c:4:\d+: error:'):
            program('digitalWrite(PB1, HIGH) garbage;')

    def test_file_reads_denied_in_preprocessor_and_assembler(self):
        with tempfile.TemporaryDirectory() as path:
            marker = Path(path) / 'marker.h'
            marker.write_text('#define MARKER 1\n')
            for source in (
                f'#define NAME "{marker}"\n#include NAME\nint main(void){{return MARKER;}}',
                rf'asm(".incbin \"{marker}\""); int main(void){{return 0;}}',
            ):
                with self.subTest(source=source), self.assertRaisesRegex(
                        BuildError, 'not found|Could not find'):
                    Machine(source)

    def test_initialized_and_zeroed_ram(self):
        m = program('''
            serialBegin(9600);
            char label[] = "Initialized and zeroed storage: ";
            serialPrint(label);
            serialPrintInt(value + blank);
        ''', 'volatile int value = 42; volatile int blank;')
        state = m.tick(10, {})
        self.assertTrue(state['stopped'])
        self.assertEqual(state['error'], '')
        self.assertEqual(state['serial'], 'Initialized and zeroed storage: 42')
        self.assertEqual(m.tick(10, {})['serial'], '')

    def test_software_float_and_long_division(self):
        m = program('''
            serialBegin(115200);
            int raw = analogRead(PA3);
            volatile float f = raw / 2.0f;
            volatile double g = raw * 3.125;
            volatile uint64_t z = 123456789012ULL;
            serialPrintInt((int)(g - f));
            serialWrite(' ');
            serialPrintInt(z / raw);
        ''')
        state = m.tick(50, {'adc3': 2048})
        self.assertEqual(state['error'], '')
        self.assertTrue(state['stopped'])
        self.assertEqual(state['serial'], f'5376 {123456789012 // 2048}')

    def test_reject_out_of_ram(self):
        with self.assertRaisesRegex(BuildError, 'stack|overflow|fit'):
            program('buffer[0] = 3;', 'volatile char buffer[20480];')

    def test_exception_and_watchdog(self):
        m = program('*(volatile unsigned *)0x60000000 = 1;')
        state = m.tick(10, {})
        self.assertTrue(state['stopped'])
        self.assertIn('0x60000000', state['error'])
        m = program('while (1) {}')
        for _ in range(2):
            state = m.tick(10, {})
            self.assertFalse(state['stopped'])
            self.assertEqual(state['error'], '')
        self.assertEqual(state['time'], 20)

    def test_gpio_clock_gate_and_bsrr(self):
        m = program('''
            GPIOB->CRL = 0x22222222;
            RCC->APB2ENR = RCC_APB2ENR_IOPBEN;
            GPIOB->ODR = 3;
            delay(10);
            GPIOB->CRL = 0x22222222;
            GPIOB->BSRR = (1u << 16) | (1u << 2);
            delay(10);
            GPIOB->BRR = 1u << 1;
        ''')
        a = m.tick(1, {})
        self.assertEqual(a['pins']['PB0'], 0)
        self.assertEqual(a['pins']['PC13'], 1)
        self.assertEqual(a['apb']['GPIOB_ODR'], 3)
        b = m.tick(10, {})
        self.assertEqual(b['pins']['PB0'], 0)
        self.assertEqual(b['pins']['PB1'], 1)
        self.assertEqual(b['pins']['PB2'], 1)
        self.assertEqual(m.tick(10, {})['apb']['GPIOB_ODR'], 4)

    def test_cortex_m3_bit_band_aliases(self):
        m = program('''
            pinMode(PB0, OUTPUT);
            pinMode(PB1, OUTPUT);
            digitalWrite(PB1, HIGH);
            volatile uint32_t *pb0 = (volatile uint32_t *)0x42218180u;
            *pb0 = 1;
            volatile uint32_t *flags = (volatile uint32_t *)0x20000100u;
            volatile uint32_t *bit = (volatile uint32_t *)0x22002038u;
            *flags = 5;
            *bit = *pb0;
            serialBegin(9600);
            serialPrintInt(*flags);
            serialWrite(' ');
            serialPrintInt(*bit);
        ''')
        state = m.tick(10, {})
        self.assertEqual(state['apb']['GPIOB_ODR'], 3)
        self.assertEqual(state['serial'], '16389 1')

    def test_pa3_and_uart_rx(self):
        m = program('''
            serialBegin(115200);
            serialPrintInt(analogRead(PA0));
            serialWrite(' ');
            serialPrintInt(analogRead(PA3));
            serialWrite(' ');
            serialPrintInt(serialRead());
            serialWrite(' ');
            serialPrintInt(serialRead());
        ''')
        state = m.tick(10, {'adc': 123, 'adc3': 456, 'rx': 'A'})
        self.assertEqual(state['serial'], '123 456 65 -1')

    def test_serial_timestamps_and_fragments(self):
        m = program(r'''
            serialBegin(9600);
            serialPrint("A\n\r\n");
            delay(10);
            serialPrint("B");
            delay(5);
            serialPrint("C\n");
            delay(15);
            serialPrint("D");
            delay(10);
            serialPrint("E\n");
        ''')
        state = m.tick(35, {})
        self.assertEqual(state['serial'], 'A\n\r\nBC\nD')
        self.assertEqual(state['serialTimes'], [0, 10, 30])
        state = m.tick(10, {})
        self.assertEqual(state['serial'], 'E\n')
        self.assertEqual(state['serialTimes'], [40])
        self.assertEqual(m.tick(10, {})['serialTimes'], [])

    def test_timeout_and_pwm_clamp(self):
        m = program('''
            serialBegin(115200);
            serialPrintInt(distanceCm());
            pwmWrite(PB0, 153);
            delay(500);
        ''')
        answer = m.tick(100, {'distance': 0})
        self.assertEqual(answer['serial'], '-1')
        self.assertEqual(answer['duty'], 100)
        self.assertEqual(answer['pwmHz'], 1000)

    def test_systick_preemption_and_min_period(self):
        m = program('''
            SysTick->LOAD = 7999;
            SysTick->CTRL = 7;
            delay(20);
            serialBegin(9600);
            serialPrintInt(count);
        ''', 'volatile int count; void SysTick_Handler(void) { count++; }')
        self.assertEqual(m.tick(30, {})['serial'], '20')
        m = program('SysTick->LOAD = 4; SysTick->CTRL = 7; delay(10);')
        self.assertIn('1 ms', m.tick(10, {})['error'])

    def test_breakpoint_resume_on_same_line(self):
        m = program('while (1) {\n    delay(10);\n}')
        options = {'breakpoints': [5]}
        for n in range(3):
            state = m.tick(100, options)
            self.assertTrue(state['break'])
            self.assertEqual(state['line'], 5)
            self.assertEqual(state['time'], n * 10)
        stepped = m.tick(-1, options)
        self.assertFalse(stepped['break'])
        self.assertNotEqual(stepped['registers']['pc'], state['registers']['pc'])


if __name__ == '__main__':
    unittest.main()
