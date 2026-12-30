#include "lab.h"

void trim(int *sample) {
    int corrected = *sample - 3;
    *sample = corrected;
    serialPrintInt(corrected);
    serialPrint("\n");
}

int main(void) {
    serialBegin(115200);
    int raw = 50;
    trim(&raw);
    serialPrintInt(raw);
    serialPrint("\n");
    return 0;
}
