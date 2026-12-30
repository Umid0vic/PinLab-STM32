#include "lab.h"

int main(void) {
    serialBegin(115200);

    while (1) {
        int raw = analogRead(PA0);
        // Add half the divisor to round.
        int mv = (raw * 3300 + 2047) / 4095;
        serialPrintInt(raw);
        serialPrint(" counts | ");
        serialPrintInt(mv);
        serialPrint(" mV\n");
        delay(250);
    }
}
