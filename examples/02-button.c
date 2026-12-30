#include "lab.h"

int main(void) {
    pinMode(PA1, INPUT);
    pinMode(PB0, OUTPUT);

    while (1) {
        int pressed = digitalRead(PA1);
        digitalWrite(PB0, pressed);
        delay(10);
    }
}
