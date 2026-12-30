"""Compile and execute the exact examples published in the lesson picker."""
import json
import subprocess
import unittest
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

from engine import Machine
from engine.board_project import export_project


class LessonTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        js = 'import {lessons} from "./web/src/lessons.js";console.log(JSON.stringify(lessons))'
        output = subprocess.check_output(
            ["node", "--input-type=module", "-e", js],
            cwd=Path(__file__).resolve().parents[1],
            text=True,
        )
        cls.lessons = json.loads(output)
        cls.sources = {lesson["id"]: lesson["source"] for lesson in cls.lessons}

    def test_curriculum(self):
        self.assertEqual(len(self.lessons), len(self.sources), "Duplicate lesson id")
        for lesson in self.lessons:
            with self.subTest(lesson=lesson["id"]):
                test = "test_" + lesson["id"].replace("-", "_")
                self.assertTrue(hasattr(self, test), "Missing simulation test")
                self.assertIn(lesson["answer"], range(len(lesson["choices"])))
                self.assertEqual(len(set(lesson["choices"])), len(lesson["choices"]))
                self.assertTrue(lesson["steps"])
                for field in ("description", "challenge", "hint", "question", "explanation"):
                    self.assertTrue(lesson[field])

    def boot(self, name, *, replace=None):
        source = self.sources[name]
        if replace:
            self.assertIn(replace[0], source)
            source = source.replace(*replace)
        self.machine = Machine(source)
        self.inputs = dict(adc=0, adc3=0, motion=False, button=False, distance=0,
                           tmp102=None, mcp3008=None,
                           rx="", breakpoints=[])

    def advance(self, ms, **changes):
        """Like the UI, send RX bytes once but hold the other inputs steady."""
        self.inputs.update(changes)
        output = []
        self.events = []
        while ms:
            interval = min(100, ms)
            self.state = self.machine.tick(interval, self.inputs)
            self.inputs["rx"] = ""
            self.assertFalse(self.state.get("error"), self.state.get("error"))
            self.assertFalse(self.state.get("stopped"), self.state)
            output.append(self.state["serial"])
            self.events.extend((event["bus"], " ".join(event["detail"].split()))
                               for event in self.state.get("bus", []))
            ms -= interval
        self.led = self.state["pins"]["PB0"]
        return "".join(output)

    def check_blink(self, name):
        self.boot(name)
        for duration, state in [(100, 1), (500, 0), (500, 1)]:
            self.advance(duration)
            self.assertEqual(self.led, state)

    def test_blink(self):
        self.check_blink("blink")

    def test_gpio(self):
        self.check_blink("gpio")

    def test_button(self):
        self.boot("button")
        for pressed in (False, True, False):
            self.advance(50, button=pressed)
            self.assertEqual(self.led, int(pressed))

    def test_uart(self):
        self.boot("uart")
        self.assertIn("Send 1", self.advance(100))
        self.assertIn("LED on", self.advance(100, rx="1\n"))
        self.assertEqual(self.led, 1)
        self.assertEqual(self.advance(100, rx="x\n"), "")
        self.assertEqual(self.led, 1)
        self.assertIn("LED off", self.advance(100, rx="0\n"))
        self.assertEqual(self.led, 0)

    def test_pot(self):
        self.boot("pot")
        for raw, mv in [(0, 0), (2048, 1650), (4095, 3300)]:
            self.assertIn(f"ADC: {raw}  |  mV: {mv}\n", self.advance(300, adc=raw))

    def test_light(self):
        self.boot("light")
        for pct in (34, 39, 40, 41, 100, 0):
            result = self.advance(550, adc=round(pct * 4095 / 100))
            label = "ON" if pct < 40 else "OFF"
            self.assertIn(f"Light: {pct}%  |  LED: {label}\n", result)
            self.assertEqual(self.led, int(pct < 40))

    def test_temp(self):
        self.boot("temp")
        for c in (-10, 0, 25, 29, 30, 45):
            raw = round((500 + 10 * c) * 4095 / 3300)
            self.assertIn(f"Temperature: {c} C\n", self.advance(550, adc=raw))
            self.assertEqual(self.led, int(c >= 30))

    def test_pwm(self):
        self.boot("pwm")
        for pct in (0, 25, 50, 100):
            result = self.advance(150, adc=round(pct * 4095 / 100))
            self.assertIn(f"Duty: {pct}%\n", result)
            self.assertEqual(self.state["duty"], pct)

    def test_motion(self):
        self.boot("motion")
        self.assertEqual(self.advance(100), "")
        self.assertEqual(self.advance(300, motion=True), "Motion events: 1\n")
        self.assertEqual(self.led, 1)
        self.assertEqual(self.advance(100, motion=False), "")
        self.assertEqual(self.led, 0)
        self.assertEqual(self.advance(100, motion=True), "Motion events: 2\n")

    def test_distance(self):
        self.boot("distance")
        for cm in (100, 30, 31, 2, 400):
            result = self.advance(250, distance=cm)
            self.assertIn(f"Distance: {cm} cm\n", result)
            self.assertEqual(self.led, int(cm <= 30))

    def test_timing(self):
        self.boot("timing")
        self.advance(100)
        self.assertEqual(self.state["pins"]["PC13"], 1)
        self.advance(50, button=True)
        self.assertEqual(self.led, 1)
        self.assertEqual(self.state["pins"]["PC13"], 1)
        self.advance(450, button=False)
        self.assertEqual(self.led, 0)
        self.assertEqual(self.state["pins"]["PC13"], 0)

    def test_systick(self):
        self.boot("systick")
        self.assertIn("Ticks: 0\n", self.advance(100))
        self.assertEqual(self.led, 0)
        self.assertEqual(self.advance(500), "")
        self.assertEqual(self.led, 1)
        self.assertRegex(self.advance(500), r"Ticks: (99|100|101)\n")
        self.assertEqual(self.led, 0)

    def test_asm(self):
        self.boot("asm")
        for raw in (0, 255, 256, 2048, 4095):
            self.assertIn(f"Level: {raw >> 8}\n", self.advance(300, adc=raw))

    def test_asm_breakpoint_walkthrough(self):
        self.boot("asm")
        self.inputs.update(adc=2048, breakpoints=[10])
        initial = self.machine.tick(100, self.inputs)
        self.assertTrue(initial["break"])
        self.assertEqual(initial["line"], 10)
        mnemonic, operands = initial["asm"].split(" ", 1)
        self.assertEqual(mnemonic, "lsrs")
        dest, src, amount = operands.split(", ")
        self.assertEqual(amount, "#8")
        self.assertEqual(initial["registers"][src], 2048)
        stepped = self.machine.tick(-1, self.inputs)
        self.assertEqual(stepped["registers"][dest], 8)

    def test_porch(self):
        self.boot("porch")
        # At 40% the previous crossing determines the state of the light.
        for pct, moving, dark in [
            (20, False, True), (20, True, True), (40, True, True),
            (45, True, True), (46, True, False), (40, True, False),
            (35, True, False), (34, True, True), (34, False, True),
        ]:
            result = self.advance(250, adc=round(pct * 4095 / 100), motion=moving)
            self.assertIn("Dark" if dark else "Bright", result)
            self.assertIn("Motion" if moving else "Idle", result)
            self.assertEqual(self.led, int(dark and moving))

    def test_hal_blink(self):
        self.check_blink("hal-blink")

    def test_hal_projects(self):
        for name, source in self.sources.items():
            if not name.startswith("hal-"):
                continue
            with self.subTest(lesson=name), ZipFile(BytesIO(export_project(source))) as project:
                self.assertIsNone(project.testzip())
                self.assertEqual(project.read("BluePill/Core/Src/main.c"), source.encode())
                for path in [
                    "Makefile", "STM32F103C8.ld", "Core/Src/startup.c",
                    "Core/Inc/stm32f1xx_hal_conf.h",
                    "Drivers/CMSIS/Include/core_cm3.h",
                    "Drivers/CMSIS/Device/ST/STM32F1xx/Source/Templates/system_stm32f1xx.c",
                    *(f"Drivers/STM32F1xx_HAL_Driver/Src/stm32f1xx_hal_{mod}.c"
                      for mod in ("gpio", "uart", "i2c", "spi", "dma", "adc")),
                ]:
                    self.assertGreater(project.getinfo("BluePill/" + path).file_size, 0)

    def test_reject_simulator_only_exports(self):
        for source in (self.sources["light"], '#include "lab.h"\n' + self.sources["hal-i2c"]):
            with self.assertRaisesRegex(ValueError, 'lab.h'):
                export_project(source)

    def test_hal_uart(self):
        self.boot("hal-uart")
        for duration, state in [(100, 1), (500, 0), (500, 1)]:
            label = "ON" if state else "OFF"
            self.assertEqual(self.advance(duration), f"LED: {label}\r\n")
            self.assertEqual(self.led, state)

    def test_hal_i2c(self):
        self.boot("hal-i2c")
        for temp in (22.5, 29.9375, 30, -0.0625, -40, 125):
            output = self.advance(550, tmp102=temp)
            self.assertIn(f"TMP102: {temp:.4f} C\r\n", output)
            self.assertEqual(self.led, int(temp >= 30))
            # Normal-mode TMP102 returns the signed code left-aligned.
            word = (int(temp * 16) << 4) & 0xFFFF
            self.assertEqual(self.events[:2], [
                ("I2C1", "0x48 W 00"),
                ("I2C1", f"0x48 R {word >> 8:02X} {word & 255:02X}"),
            ])
        self.assertIn("TMP102 read failed", self.advance(650, tmp102=None))
        self.assertEqual(self.led, 0)
        self.assertIn("TMP102: 32.0000 C", self.advance(650, tmp102=32))
        self.assertEqual(self.led, 1)

    def test_hal_spi(self):
        self.boot("hal-spi")
        for code in (0, 511, 512, 1023):
            self.assertIn(f"CH0: {code}\r\n", self.advance(300, mcp3008=code))
            self.assertEqual(self.led, int(code >= 512))
            self.assertEqual(self.state["pins"]["PA4"], 1)  # CS idle high
            frame = f"TX 01 80 00 RX 00 {code >> 8:02X} {code & 255:02X}"
            self.assertIn(("SPI1", frame), self.events)

    def test_hal_dma(self):
        self.boot("hal-dma")
        self.assertEqual(self.advance(1100), "Copy OK\r\n" * 3)
        self.assertEqual(self.led, 1)
        self.assertEqual(self.events.count(("DMA1", "CH1 Memory copy 4 × 4 B")), 3)

    def test_hal_dma_increment_experiment(self):
        self.boot("hal-dma", replace=("DMA_MINC_ENABLE", "DMA_MINC_DISABLE"))
        self.assertEqual(self.advance(100), "Mismatch\r\n")
        self.assertEqual(self.led, 0)

    def test_hal_uart_dma(self):
        self.boot("hal-uart-dma")
        # The completion callback toggles PB0. A missing IRQ fails the next send.
        for duration, state in [(100, 1), (500, 0), (500, 1)]:
            self.assertEqual(self.advance(duration), "USART1 via DMA\r\n")
            self.assertIn(("DMA1", "CH4 USART1 TX 16 × 1 B"), self.events)
            self.assertEqual(self.led, state)

    def test_hal_adc_dma(self):
        self.boot("hal-adc-dma")
        for code in (0, 2047, 2048, 4095):
            self.assertIn(f"ADC1: {code}\r\n", self.advance(300, adc=code))
            self.assertIn(("DMA1", "CH1 ADC1 RX 1 × 4 B"), self.events)
            self.assertEqual(self.led, int(code >= 2048))

    def test_hal_i2c_dma(self):
        self.boot("hal-i2c-dma")
        for temp in (-0.0625, 29.9375, 30, 125):
            output = self.advance(550, tmp102=temp)
            self.assertIn(f"I2C DMA: {temp:.4f} C\r\n", output)
            self.assertEqual(self.led, int(temp >= 30))
            self.assertIn(("DMA1", "CH7 I2C1 RX 2 × 1 B"), self.events)
        self.assertIn("I2C DMA failed", self.advance(650, tmp102=None))
        self.assertIn(("I2C1", "0x48 W NACK"), self.events)
        # A failed read requires restarting the board, even after reconnection.
        self.assertEqual(self.advance(650, tmp102=22.5), "")
        self.assertEqual(self.events, [])

    def test_hal_spi_dma(self):
        self.boot("hal-spi-dma")
        for code in (0, 511, 512, 1023):
            self.assertIn(f"SPI DMA: {code}\r\n", self.advance(300, mcp3008=code))
            self.assertIn(("DMA1", "CH2 SPI1 RX 3 × 1 B"), self.events)
            self.assertIn(("DMA1", "CH3 SPI1 TX 3 × 1 B"), self.events)
            self.assertEqual(self.state["pins"]["PA4"], 1)
            self.assertEqual(self.led, int(code >= 512))
        self.assertIn("Check SPI wiring", self.advance(300, mcp3008=None))
        self.assertEqual(self.led, 0)
        self.assertIn("SPI DMA: 1023", self.advance(300, mcp3008=1023))
        self.assertEqual(self.led, 1)

    def test_hal_bus_dma_timeout(self):
        # Suppress the completion signal to exercise each 100 ms timeout.
        for bus in ("i2c", "spi"):
            with self.subTest(bus=bus):
                self.boot(f"hal-{bus}-dma", replace=("result = HAL_OK;", "result = HAL_BUSY;"))
                self.assertEqual(self.advance(60, tmp102=20, mcp3008=42), "")
                self.assertIn(f"{bus.upper()} DMA failed", self.advance(80))
                if bus == "spi":
                    self.assertEqual(self.state["pins"]["PA4"], 1)


if __name__ == "__main__":
    unittest.main()
