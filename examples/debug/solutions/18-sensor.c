#include "lab.h"

int main(void) {
    serialBegin(115200);
    int raw = analogRead(PA0);
    int bars = raw * 10 / 4095;
    serialPrintInt(bars);
    serialPrint(" bars\n");
    return 0;
}
