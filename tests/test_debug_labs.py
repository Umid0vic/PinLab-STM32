"""Run the published debug challenges and their repairs on the ARM simulator."""
import difflib
import json
from pathlib import Path
import subprocess
import unittest

from engine import Machine


# Check the actual fault and the desired behavior separately from the UI data.
TRANSCRIPTS = {
    'c-scope': ('0\n', '3\n'),
    'c-define': ('9\n', '12\n'),
    'c-enum': ('Green\nRed\n', 'Green\n'),
    'c-boundaries': ('-1 invalid\n0 valid\n4095 valid\n4096 valid\n',
                     '-1 invalid\n0 valid\n4095 valid\n4096 invalid\n'),
    'c-queue': ('AMR\n', 'ARM\n'),
    'c-registers': ('-8\n', '8\n'),
    'c-hello': ('Tap Start to begin\n', 'Tap "Start" to begin\n'),
    'c-lines': ('1 Load\n3 Run\n', '1 Load\n2 Check\n3 Run\n'),
    'c-variable': ('A 4 B 4\n', 'A 3 B 4\n'),
    'c-assignment': ('2 packets\n', '10 packets\n'),
    'c-math': ('22 ms\n', '30 ms\n'),
    'c-division': ('0%\n', '87%\n'),
    'c-if': ('Open\n', 'Locked\n'),
    'c-logic': ('Start\n', 'Idle\n'),
    'c-while': ('2 frames\n', '3 frames\n'),
    'c-for': ('0 settings\n', '16 settings\n'),
    'c-function': ('-8 counts\n', '8 counts\n'),
    'c-array': ('12 readings\n', '3 readings\n'),
    'c-string': ('RESE\n', 'RESET\n'),
    'c-struct': ('CH2 = 19\n', 'CH2 = 12\n'),
    'c-pointer': ('47\n50\n', '47\n47\n'),
    'c-width': ('251 steps\n', '-5 steps\n'),
    'c-bits': ('4\n', '9\n'),
    'c-sensor': ('0 bars\n', '5 bars\n'),
    'c-led': ('PB0 = 0\n', 'PB0 = 1\n'),
    'c-bridge': ('PB0 1\nPC13 1\n', 'PB0 1\nPC13 0\n'),
}


class DebugLabTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        script = """
import { cLessons } from './web/src/cLessons.js'
import { debugLabs } from './web/src/debugLabs.js'
import { reviewFor } from './web/src/review.js'
const cards = cLessons.map(l => reviewFor(l.id))
const sensors = Object.fromEntries(cLessons.map(l => [l.id, l.sensor]))
console.log(JSON.stringify({sensors, debugLabs, cards}))
"""
        published = json.loads(subprocess.check_output(
            ['node', '--input-type=module', '-e', script],
            cwd=Path(__file__).resolve().parents[1],
        ))
        cls.cards = published['cards']
        cls.sensors = published['sensors']
        cls.labs = published['debugLabs']

    def execute(self, source, adc=0, adc3=0):
        machine = Machine(source)
        self.assertFalse(machine.warnings, machine.warnings)
        state = machine.tick(100, {'adc': adc, 'adc3': adc3})
        self.assertFalse(state['error'], state['error'])
        self.assertTrue(state['stopped'], 'The program should finish by returning from main.')
        return state

    def test_flashcards(self):
        self.assertEqual(len(set(card['question'] for card in self.cards)), len(TRANSCRIPTS))
        for card in self.cards:
            self.assertTrue(card['answer'].strip())
            self.assertIn(card['chapter'], range(1, 70))
            self.assertRegex(card['url'], r'^https://umid0vic\.github\.io/c-lang/[a-z0-9-]+\.html$')

    def test_one_repair_per_lesson(self):
        self.assertEqual(self.labs.keys(), self.sensors.keys())
        self.assertEqual(self.labs.keys(), TRANSCRIPTS.keys())
        for name, lab in self.labs.items():
            with self.subTest(name=name):
                for key in ('prompt', 'hint', 'explanation', 'source', 'solution', 'goal'):
                    self.assertTrue(lab[key].strip(), key)
                for key in ('source', 'solution'):
                    self.assertIn('#include "lab.h"', lab[key])
                    self.assertEqual(lab[key].count('int main(void)'), 1)
                changes = difflib.SequenceMatcher(
                    a=lab['source'].splitlines(), b=lab['solution'].splitlines()
                ).get_opcodes()
                edits = [op for op in changes if op[0] != 'equal']
                self.assertEqual(len(edits), 1)
                _, a, b, x, y = edits[0]
                self.assertEqual(max(b - a, y - x), 1)

    def test_bugs_and_repairs_on_default_circuit(self):
        defaults = {'none': 0, 'pot': 2048, 'light': 1310}
        for name, (fault, goal) in TRANSCRIPTS.items():
            lab = self.labs[name]
            self.assertNotEqual(fault, goal)
            self.assertEqual(lab['goal'], goal)
            for key, expected in (('source', fault), ('solution', goal)):
                with self.subTest(name=name, version=key):
                    state = self.execute(lab[key], defaults[self.sensors[name]])
                    self.assertEqual(state['serial'], expected)

    def test_knob_channel_and_lamp_threshold(self):
        knob = self.labs['c-sensor']['solution']
        for code, bars in [(0, 0), (2048, 5), (4095, 10)]:
            with self.subTest(code=code):
                self.assertEqual(self.execute(knob, code, 4095 - code)['serial'], f'{bars} bars\n')
        lamp = self.labs['c-led']['solution']
        for code, level in [(2047, 1), (2048, 0)]:
            with self.subTest(code=code):
                state = self.execute(lamp, code)
                self.assertEqual(state['pins']['PB0'], level)
                self.assertEqual(state['serial'], f'PB0 = {level}\n')

    def test_both_lamps_use_their_own_active_level(self):
        for key, green in [('source', 1), ('solution', 0)]:
            state = self.execute(self.labs['c-bridge'][key])
            self.assertEqual((state['pins']['PB0'], state['pins']['PC13']), (1, green))

    def test_repairs_handle_different_data(self):
        cases = [
            ('c-array', '17, 26, 31', '9, 2, 1, 0', '4 readings\n'),
            ('c-pointer', 'int raw = 50;', 'int raw = 2;', '-1\n-1\n'),
            ('c-if', 'received = 348', 'received = 347', 'Open\n'),
            ('c-logic', 'armed = 0', 'armed = 1', 'Start\n'),
            ('c-while', 'bytes = 12', 'bytes = 11', '2 frames\n'),
            ('c-bits', 'switches = 13u', 'switches = 3u', '3\n'),
        ]
        for name, original, replacement, expected in cases:
            with self.subTest(name=name):
                source = self.labs[name]['solution']
                self.assertIn(original, source)
                self.assertEqual(self.execute(source.replace(original, replacement))['serial'], expected)


if __name__ == '__main__':
    unittest.main()
