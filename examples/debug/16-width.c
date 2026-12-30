#include "lab.h"

int main(void) {
    serialBegin(115200);
    uint8_t previous = 9;
    uint8_t current = 4;
    uint8_t change = current - previous;
    serialPrintInt(change);
    serialPrint(" steps\n");
    return 0;
}
