#include "lab.h"

int main(void) {
    serialBegin(115200);
    pinMode(PA1, INPUT);
    pinMode(PB1, OUTPUT);  // Red
    pinMode(PB0, OUTPUT);  // Green
    int previous = -1;

    while (1) {
        int pressed = digitalRead(PA1);
        digitalWrite(PB1, !pressed);
        digitalWrite(PB0, pressed);

        // Report only changes, including startup.
        if (pressed != previous) {
            serialPrint(pressed ? "GO\n" : "STOP\n");
            previous = pressed;
        }
        delay(50);
    }
}
