#include "lab.h"

int main(void) {
    pinMode(PB0, OUTPUT);
    serialBegin(115200);

    while (1) {
        int cm = distanceCm();
        int close = cm > 0 && cm <= 30;
        digitalWrite(PB0, close);

        serialPrint("Distance: ");
        serialPrintInt(cm);
        serialPrint(" cm\n");
        delay(200);
    }
}
