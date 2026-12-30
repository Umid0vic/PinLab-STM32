#include "lab.h"

int main(void) {
    pinMode(PA2, INPUT);
    pinMode(PB0, OUTPUT);
    serialBegin(115200);
    int dark = 0;

    while (1) {
        int raw = analogRead(PA0);
        int light = (raw * 100 + 2047) / 4095;
        if (light < 35) dark = 1;
        if (light > 45) dark = 0;

        int motion = digitalRead(PA2);
        int on = dark && motion;
        digitalWrite(PB0, on);

        serialPrint(dark ? "Dark" : "Bright");
        serialPrint(motion ? "  Motion" : "  Idle");
        serialPrint(on ? "  ON\n" : "  OFF\n");
        delay(200);
    }
}
