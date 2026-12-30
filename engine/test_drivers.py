"""The breadboard receives the pin drive mode separately from its sampled voltage."""
import unittest

from engine import Machine


class DriverTests(unittest.TestCase):
    def test_output_pull_and_undriven_inputs(self):
        machine = Machine('''#include "lab.h"
        int main(void) {
            pinMode(PA0, INPUT_ANALOG);
            pinMode(PA1, INPUT_PULLUP);
            pinMode(PA2, INPUT_PULLDOWN);
            pinMode(PA3, INPUT);
            pinMode(PB1, OUTPUT);
            digitalWrite(PB1, HIGH);
            delay(100);
            digitalWrite(PB1, LOW);
            delay(100);
        }''')
        frame = machine.tick(50, {'patches': {'PA1': 0, 'PA2': 4095, 'PA3': 4095}})
        self.assertEqual(frame['pins']['PA1'], 0)
        self.assertEqual(frame['pins']['PA2'], 1)
        self.assertEqual(frame['pins']['PA3'], 1)
        for pin, state in [('PA0', 'analog'), ('PA1', 'pullup'), ('PA2', 'pulldown'),
                           ('PA3', 'input'), ('PB1', 'high'), ('PC13', 'input')]:
            self.assertEqual(frame['drivers'][pin], state)
        self.assertEqual(machine.tick(100, {})['drivers']['PB1'], 'low')

    def test_pwm_and_open_drain(self):
        machine = Machine('''#include "lab.h"
        int main(void) {
            pwmWrite(PB0, 40);
            GPIOB->CRL = (GPIOB->CRL & ~(15u << 4)) | (6u << 4);
            digitalWrite(PB1, HIGH);
            delay(50);
            digitalWrite(PB1, LOW);
            delay(50);
        }''')
        first = machine.tick(25, {})
        self.assertEqual(first['drivers']['PB0'], 'pwm')
        self.assertEqual(first['duty'], 40)
        self.assertEqual(first['drivers']['PB1'], 'input')
        self.assertEqual(machine.tick(50, {})['drivers']['PB1'], 'low')
