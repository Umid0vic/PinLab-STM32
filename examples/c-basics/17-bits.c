#include "lab.h"

int main(void) {
    serialBegin(115200);
    unsigned lamp = 1u << 0;
    unsigned fan = 1u << 2;
    unsigned flags = lamp | fan;

    serialPrintInt(flags);
    serialPrint("\n");
    if (flags & fan) {
        serialPrint("Fan on\n");
    }
    return 0;
}
