"""Generate GPIO cases through the production Python-to-Blood adapter."""
import json
from random import Random

from engine.peripherals import GPIOA, Peripherals


def main():
    random = Random(78313)
    board = Peripherals()
    cases = []
    for _ in range(8192):
        crl = random.getrandbits(32)
        crh = random.getrandbits(32)
        odr = random.getrandbits(16)
        wired = random.getrandbits(16)
        levels = random.getrandbits(16)
        digital = random.randrange(2)
        bsrr = random.getrandbits(32)
        brr = random.getrandbits(16)
        board.reg[GPIOA] = crl
        board.reg[GPIOA + 4] = crh
        board.reg[GPIOA + 12] = odr
        board.wired[GPIOA] = wired
        board.levels[GPIOA] = levels
        pins = board._pins(GPIOA, bool(digital))
        board._gpio_write(GPIOA, 16, bsrr, 0xFFFFFFFF)
        set_reset = board.reg[GPIOA + 12]
        board.reg[GPIOA + 12] = odr
        board._gpio_write(GPIOA, 20, brr, 0xFFFFFFFF)
        reset = board.reg[GPIOA + 12]
        cases.append([crl, crh, odr, wired, levels, digital, pins, bsrr, set_reset, brr, reset])
    print(json.dumps(cases, separators=(',', ':')))


if __name__ == '__main__':
    main()
