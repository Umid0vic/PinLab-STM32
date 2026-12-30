"""Build each exported HAL project with Arm GCC and run its ELF in PinLab."""
import json
import shutil
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from engine import Machine
from engine.cube import export_cube, import_project, sample_project
from engine.firmware import flash_bytes


INPUTS = dict(tmp102=26.5, mcp3008=724, adc=3333)
# Expected PB0 at 100 and 600 ms, followed by complete UART lines.
EXPECTED = {
    "hal-blink": ((1, 0), []),
    "hal-uart": ((1, 0), ["LED: ON", "LED: OFF"]),
    "hal-i2c": ((0, 0), ["TMP102: 26.5000 C"] * 2),
    "hal-spi": ((1, 1), ["CH0: 724"] * 3),
    "hal-dma": ((1, 1), ["Copy OK"] * 2),
    "hal-uart-dma": ((1, 0), ["USART1 via DMA"] * 2),
    "hal-adc-dma": ((1, 1), ["ADC1: 3333"] * 3),
    "hal-i2c-dma": ((0, 0), ["I2C DMA: 26.5000 C"] * 2),
    "hal-spi-dma": ((1, 1), ["SPI DMA: 724"] * 3),
}


def build(source, sample=False):
    with TemporaryDirectory() as work:
        archive = Path(work) / "project.zip"
        archive.write_bytes(sample_project() if sample else export_cube(source))
        with ZipFile(archive) as project:
            project.extractall(work)
        root = Path(work) / "BluePill"
        if (root / "Core/Src/main.c").read_bytes() != source.encode():
            raise AssertionError("Export changed main.c")
        subprocess.run(["make", "-j3", "-s"], cwd=root, check=True)
        elf = (root / "build/bluepill.elf").read_bytes()
        if flash_bytes(elf, "elf") != flash_bytes((root / "build/bluepill.hex").read_bytes(), "hex"):
            raise AssertionError("Mismatched ELF and HEX load images")
        return elf


def simulate(elf):
    # Load the actual GCC flash bytes from reset, just like Cube tools.
    board = Machine.from_binary(flash_bytes(elf, "elf"))
    serial, first = "", None
    for _ in range(60):  # Allow the emulator to yield early on slow hosts.
        state = board.tick(100, INPUTS)
        if state["stopped"] or state["error"]:
            raise RuntimeError(state["error"] or "Board stopped unexpectedly")
        serial += state["serial"]
        if first is None and state["time"] >= 100:
            first = state["pins"]["PB0"]
        if state["time"] >= 600:
            return (first, state["pins"]["PB0"]), serial.splitlines()
    raise TimeoutError("Board did not reach 600 ms")


def main():
    for tool in ("node", "make", "arm-none-eabi-gcc", "arm-none-eabi-objcopy", "arm-none-eabi-size"):
        if not shutil.which(tool):
            raise SystemExit(f"Missing tool on PATH: {tool}")
    js = 'import {halLessons} from "./web/src/halLessons.js";console.log(JSON.stringify(halLessons))'
    lessons = json.loads(subprocess.check_output(["node", "--input-type=module", "-e", js], cwd=ROOT))
    if {lesson["id"] for lesson in lessons} != EXPECTED.keys():
        raise AssertionError("Update EXPECTED to cover the HAL lesson set")
    demo = import_project(sample_project())
    if simulate(build(demo["source"], sample=True)) != ((1, 0), ["LED ON", "LED OFF"]):
        raise AssertionError("Unexpected multi-file CubeIDE sample behavior")
    print("PASS CubeIDE sample")
    for lesson in lessons:
        name = lesson["id"]
        print(f"Building {name}", flush=True)
        actual = simulate(build(lesson["source"]))
        if actual != EXPECTED[name]:
            raise AssertionError(f"{name} expected {EXPECTED[name]}, got {actual}")
        print(f"PASS {name}")


if __name__ == "__main__":
    main()
