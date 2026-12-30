#include "lab.h"

int main(void) {
    serialBegin(115200);
    int raw = analogRead(PA0);
    int percent = (raw * 100 + 2047) / 4095;
    serialPrintInt(percent);
    serialPrint("%\n");
    return 0;
}
