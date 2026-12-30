#include "lab.h"

int main(void) {
    serialBegin(115200);
    unsigned switches = 13u;
    unsigned mask = 1u << 2;
    switches = switches & ~mask;
    serialPrintInt(switches);
    serialPrint("\n");
    return 0;
}
