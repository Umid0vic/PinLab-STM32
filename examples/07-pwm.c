#include "lab.h"

int main(void) {
    serialBegin(115200);

    while (1) {
        int raw = analogRead(PA0);
        int duty = (raw * 100 + 2047) / 4095;
        pwmWrite(PB0, duty);

        serialPrint("Duty: ");
        serialPrintInt(duty);
        serialPrint("%\n");
        delay(100);
    }
}
