#include "lab.h"

int main(void) {
    pinMode(PA2, INPUT);
    pinMode(PB0, OUTPUT);
    serialBegin(115200);
    int previous = LOW;
    int count = 0;

    while (1) {
        int now = digitalRead(PA2);
        if (now && !previous) {
            count++;
            serialPrint("Motion events: ");
            serialPrintInt(count);
            serialPrint("\n");
        }
        digitalWrite(PB0, now);
        previous = now;
        delay(20);
    }
}
