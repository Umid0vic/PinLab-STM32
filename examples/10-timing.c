#include "lab.h"
#include <stdint.h>

int main(void) {
    pinMode(PA1, INPUT);
    pinMode(PB0, OUTPUT);
    pinMode(PC13, OUTPUT);
    uint32_t last = millis();
    int level = HIGH;
    digitalWrite(PC13, level);

    while (1) {
        digitalWrite(PB0, digitalRead(PA1));
        uint32_t now = millis();
        if (now - last >= 500u) {
            last = now;
            level = !level;
            digitalWrite(PC13, level);
        }
        delay(5);
    }
}
