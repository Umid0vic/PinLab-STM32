#include "lab.h"

int main(void) {
    serialBegin(115200);
    pinMode(PB0, OUTPUT);
    int light = analogRead(PA0);
    digitalWrite(PB0, light < 2048);
    serialPrint("PB0 = ");
    serialPrintInt(digitalRead(PB0));
    serialPrint("\n");
    return 0;
}
