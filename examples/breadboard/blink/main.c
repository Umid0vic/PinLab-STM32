#include "lab.h"

int main(void) {
    serialBegin(115200);
    pinMode(PB0, OUTPUT);

    while (1) {
        digitalWrite(PB0, HIGH);
        serialPrint("LED on\n");
        delay(500);

        digitalWrite(PB0, LOW);
        serialPrint("LED off\n");
        delay(500);
    }
}
