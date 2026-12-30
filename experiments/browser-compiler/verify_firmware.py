"""Run the WebAssembly-compiled firmware in the reference emulator."""
from pathlib import Path
import sys

import engine

fixtures = Path(sys.argv[1])
firmware = sorted(fixtures.glob('*.elf'))
assert len(firmware) >= 24, 'Generate the 23 numbered lessons and the arithmetic example first.'
for fixture in firmware:
    elf = fixture.read_bytes()
    if hasattr(engine.Machine, 'from_elf'):
        machine = engine.Machine.from_elf(elf)
    else:
        # Also work with the previously released reference Docker image.
        engine.compile_firmware = lambda *_: (elf, '')
        machine = engine.Machine('')
    frame = machine.tick(100, {'button': True, 'tmp102': 30.0, 'adc': 4000, 'mcp3008': 600})
    assert not frame['error'], (fixture.name, frame['error'])
    expected = {
        '17-hal-i2c.c.elf': 'TMP102: 30.0000 C',
        '18-hal-spi.c.elf': 'CH0: 600',
        '19-hal-dma.c.elf': 'Copy OK',
        '20-hal-uart-dma.c.elf': 'USART1 via DMA',
        '21-hal-adc-dma.c.elf': 'ADC1: 4000',
        '22-hal-i2c-dma.c.elf': 'I2C DMA: 30.0000 C',
        '23-hal-spi-dma.c.elf': 'SPI DMA: 600',
        'arithmetic.elf': '5 1250000000\n',
    }.get(fixture.name)
    if expected:
        assert expected in frame['serial'], (fixture.name, frame['serial'])
    if fixture.name in ('01-blink.c.elf', '02-button.c.elf', '15-hal-blink.c.elf'):
        assert frame['pins']['PB0'] == 1, (fixture.name, frame['pins']['PB0'])
    print(f'{fixture.name}: OK')
