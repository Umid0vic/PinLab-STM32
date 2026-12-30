#include "lab.h"

int main(void) {
    pinMode(PB0, OUTPUT);
    serialBegin(115200);

    while (1) {
        int raw = analogRead(PA0);
        int mv = (raw * 3300 + 2047) / 4095;
        int delta = mv - 500;
        int rounding = delta < 0 ? -5 : 5;
        int c = (delta + rounding) / 10;

        digitalWrite(PB0, c >= 30);
        serialPrint("Temperature: ");
        serialPrintInt(c);
        serialPrint(" C\n");
        delay(500);
    }
}
