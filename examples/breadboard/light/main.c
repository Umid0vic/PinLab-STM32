#include "lab.h"

int main(void) {
    serialBegin(115200);
    pinMode(PB0, OUTPUT);
    int lamp = LOW;

    while (1) {
        int light = analogRead(PA0);
        if (light < 1800) {
            lamp = HIGH;
        } else if (light > 2300) {
            lamp = LOW;
        }
        // In between, keep the previous state.
        digitalWrite(PB0, lamp);
        serialPrintInt(light);
        serialPrint(lamp ? " | ON\n" : " | OFF\n");
        delay(250);
    }
}
