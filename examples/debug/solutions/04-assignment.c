#include "lab.h"

int main(void) {
    serialBegin(115200);
    int queued = 8;
    queued += 2;
    serialPrintInt(queued);
    serialPrint(" packets\n");
    return 0;
}
