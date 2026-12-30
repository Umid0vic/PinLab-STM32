#include "lab.h"

int main(void) {
    pinMode(PB0, OUTPUT);
    serialBegin(115200);

    while (1) {
        int raw = analogRead(PA0);
        int light = (raw * 100 + 2047) / 4095;
        int on = light < 40;

        digitalWrite(PB0, on);

        serialPrint("Light: ");
        serialPrintInt(light);
        serialPrint("%  |  LED: ");
        serialPrint(on ? "ON\n" : "OFF\n");
        delay(500);
    }
}
