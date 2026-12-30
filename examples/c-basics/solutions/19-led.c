#include "lab.h"

int main(void) {
    serialBegin(115200);
    pinMode(PB0, OUTPUT);
    int light = analogRead(PA0);

    if (light >= 2048) {
        digitalWrite(PB0, HIGH);
        serialPrint("Lamp on\n");
    } else {
        digitalWrite(PB0, LOW);
        serialPrint("Lamp off\n");
    }
    return 0;
}
