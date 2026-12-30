#include "lab.h"

#define FRAME_BYTES (2 + 1)

int main(void) {
    serialBegin(115200);
    int total = 4 * FRAME_BYTES;
    serialPrintInt(total);
    serialPrint("\n");
    return 0;
}
