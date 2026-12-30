#include "lab.h"

void measure(void) {
    // 20 samples, a quarter second apart.
    for (int i = 1; i <= 20; i++) {
        delay(250);
        int raw = analogRead(PA0);
        int mv = (raw * 3300 + 2047) / 4095;
        serialPrintInt(i * 250);
        serialPrint(" ms | ");
        serialPrintInt(mv);
        serialPrint(" mV\n");
    }
}

int main(void) {
    serialBegin(115200);
    pinMode(PB0, OUTPUT);

    while (1) {
        digitalWrite(PB0, HIGH);
        serialPrint("Charging\n");
        measure();

        digitalWrite(PB0, LOW);
        serialPrint("Discharging\n");
        measure();
    }
}
