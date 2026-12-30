#include "lab.h"

int main(void) {
    serialBegin(115200);

    while (1) {
        int raw = analogRead(PA0);
        int mv = (raw * 3300 + 2047) / 4095;

        serialPrint("ADC: ");
        serialPrintInt(raw);
        serialPrint("  |  mV: ");
        serialPrintInt(mv);
        serialPrint("\n");
        delay(250);
    }
}
