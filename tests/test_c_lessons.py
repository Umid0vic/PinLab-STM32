"""Use the published C basics source, including the complete practice solutions."""
import json
import subprocess
import unittest
from pathlib import Path

from engine import Machine


class CCourseTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        js = 'import {cLessons} from "./web/src/cLessons.js";console.log(JSON.stringify(cLessons))'
        cls.lessons = json.loads(subprocess.check_output(
            ["node", "--input-type=module", "-e", js],
            cwd=Path(__file__).resolve().parents[1],
        ))
        cls.by_id = {lesson["id"]: lesson for lesson in cls.lessons}

    def test_lesson_guides(self):
        self.assertEqual(self.lessons[0]["id"], "c-hello")
        self.assertEqual([lesson["id"] for lesson in self.lessons[20:26]], [
            "c-scope", "c-define", "c-enum", "c-boundaries", "c-queue", "c-registers",
        ])
        self.assertEqual(len(self.by_id), len(self.lessons))
        for lesson in self.lessons:
            with self.subTest(lesson=lesson["id"]):
                self.assertTrue(lesson["id"].startswith("c-"))
                for key in ("title", "description", "concept", "topic", "challenge",
                            "hint", "question", "explanation", "source", "solution"):
                    self.assertTrue(lesson[key].strip(), key)
                self.assertTrue(lesson["steps"])
                self.assertGreater(lesson["minutes"], 0)
                self.assertEqual(len(set(lesson["choices"])), 3)
                self.assertIn(lesson["answer"], range(3))
                self.assertNotEqual(lesson["goal"], lesson["expected"])
                lines = lesson["source"].splitlines()
                previous = 0
                self.assertGreaterEqual(len(lesson["walkthrough"]), 3)
                for step in lesson["walkthrough"]:
                    self.assertTrue(step["text"].strip())
                    line = step["line"]
                    self.assertGreater(line, previous)
                    self.assertTrue(lines[line - 1].strip())
                    previous = line

    def execute(self, source, adc=0):
        machine = Machine(source)
        self.assertFalse(machine.warnings, machine.warnings)
        frame = machine.tick(100, {"adc": adc})
        self.assertFalse(frame["error"], frame["error"])
        self.assertTrue(frame["stopped"], "A C basics lesson must finish by returning from main")
        return frame

    def test_starters_and_solutions(self):
        # ADC values at the initial 50% knob and 32% light settings.
        defaults = {"none": 0, "pot": 2048, "light": 1310}
        for lesson in self.lessons:
            for program, target in (("source", "expected"), ("solution", "goal")):
                with self.subTest(lesson=lesson["id"], program=program):
                    frame = self.execute(lesson[program], defaults[lesson["sensor"]])
                    self.assertEqual(frame["serial"], lesson[target])
                    self.assertTrue(frame["serial"].endswith("\n"))

    def test_knob_units(self):
        lesson = self.by_id["c-sensor"]
        for adc, percent, mv in [(0, 0, 0), (1024, 25, 825), (4095, 100, 3300)]:
            with self.subTest(adc=adc):
                self.assertEqual(self.execute(lesson["source"], adc)["serial"], f"{percent}%\n")
                self.assertEqual(self.execute(lesson["solution"], adc)["serial"], f"{mv} mV\n")

    def test_led_boundary(self):
        lesson = self.by_id["c-led"]
        for program in ("source", "solution"):
            for adc in (2047, 2048):
                with self.subTest(program=program, adc=adc):
                    frame = self.execute(lesson[program], adc)
                    on = adc < 2048 if program == "source" else adc >= 2048
                    self.assertEqual(frame["pins"]["PB0"], int(on))
                    self.assertEqual(frame["serial"], "Lamp on\n" if on else "Lamp off\n")

    def test_pin_configuration_reads_back_output(self):
        source = self.by_id["c-bridge"]["source"]
        for value, level in (("LOW", 0), ("HIGH", 1)):
            with self.subTest(value=value):
                frame = self.execute(source.replace("PB0, HIGH", "PB0, " + value))
                self.assertEqual(frame["pins"]["PB0"], level)
                self.assertEqual(frame["serial"], f"Level {level}\n")

    def test_previous_reading_lasts_until_reset(self):
        source = self.by_id["c-scope"]["solution"].replace("report(21);", "report(21);\n    report(21);")
        for _ in range(2):
            self.assertEqual(self.execute(source)["serial"], "20\n3\n-2\n0\n")

    def test_diagnostics_and_alarm_are_independent(self):
        starter = self.by_id["c-define"]["source"]
        verbose = starter.replace("SHOW_RAW 0", "SHOW_RAW 1")
        for adc, text in [(2999, "Normal\n"), (3000, "Warning\n"), (4095, "Warning\n")]:
            with self.subTest(adc=adc):
                self.assertEqual(self.execute(starter, adc)["serial"], text)
                self.assertEqual(self.execute(verbose, adc)["serial"], f"Raw {adc}\n{text}")

    def test_ring_wraps_more_than_once(self):
        source = self.by_id["c-queue"]["solution"]
        # A second lap must reuse the freed slots in FIFO order.
        source = source.replace("while (sendOne())", """sendOne();
    enqueue('1');
    sendOne();
    enqueue('2');
    sendOne();
    enqueue('3');
    while (sendOne())""")
        self.assertEqual(self.execute(source)["serial"], "POWER123\n")

    def test_thumb_call_walkthrough(self):
        lesson = self.by_id["c-registers"]
        for program, raw, trim in [("source", 42, 7), ("solution", 58, 12)]:
            with self.subTest(program=program):
                m = Machine(lesson[program])
                state = m.tick(100, {"breakpoints": [9]})
                self.assertTrue(state["break"])
                self.assertEqual(state["line"], 9)
                self.assertTrue(state["asm"].startswith("bl "), state["asm"])
                entry = state["registers"]
                self.assertEqual((entry["r0"], entry["r1"]), (raw, trim))
                state = m.tick(-1, {})
                self.assertEqual(state["line"], 3)
                # Thumb BL sets the return address's low bit to mark Thumb state.
                self.assertEqual(state["registers"]["lr"], (entry["pc"] + 4) | 1)
                ops = []
                for _ in range(16):
                    if state["asm"] == "subs r0, r0, r1":
                        break
                    ops.append(state["asm"].split()[0])
                    state = m.tick(-1, {})
                self.assertIn("str", ops)
                self.assertIn("ldr", ops)
                self.assertEqual(state["asm"], "subs r0, r0, r1")
                state = m.tick(-1, {})
                self.assertEqual(state["registers"]["r0"], raw - trim)
                for _ in range(8):
                    if state["asm"] == "bx lr":
                        break
                    state = m.tick(-1, {})
                self.assertEqual(state["asm"], "bx lr")
                state = m.tick(-1, {})
                self.assertEqual(state["line"], 9)
                self.assertEqual(state["registers"]["pc"], entry["pc"] + 4)
                self.assertEqual(state["registers"]["sp"], entry["sp"])
                self.assertEqual(m.tick(100, {})["serial"], f"{raw - trim}\n")


if __name__ == "__main__":
    unittest.main()
