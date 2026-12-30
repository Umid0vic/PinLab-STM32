#include "lab.h"

int main(void) {
    pinMode(PB0, OUTPUT);

    while (1) {
        digitalWrite(PB0, HIGH);
        delay(500);
        digitalWrite(PB0, LOW);
        delay(500);
    }
}
