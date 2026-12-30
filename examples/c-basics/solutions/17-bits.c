#include "lab.h"

int main(void) {
    serialBegin(115200);
    unsigned lamp = 1u << 0;
    unsigned fan = 1u << 2;
    unsigned pump = 1u << 1;
    unsigned flags = lamp | fan | pump;

    serialPrintInt(flags);
    serialPrint("\n");
    if (flags & fan) {
        serialPrint("Fan on\n");
    }
    return 0;
}
