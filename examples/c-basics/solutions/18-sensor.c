#include "lab.h"

int main(void) {
    serialBegin(115200);
    int raw = analogRead(PA0);
    int mv = (raw * 3300 + 2047) / 4095;
    serialPrintInt(mv);
    serialPrint(" mV\n");
    return 0;
}
