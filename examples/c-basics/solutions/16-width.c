#include "lab.h"

int main(void) {
    serialBegin(115200);
    uint16_t count = 255;
    serialPrintInt(count);
    serialPrint("\n");

    count = count + 1;
    serialPrintInt(count);
    serialPrint("\n");
    return 0;
}
