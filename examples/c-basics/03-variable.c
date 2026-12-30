#include "lab.h"

int main(void) {
    serialBegin(115200);
    int samples = 4;
    serialPrint("Samples = ");
    serialPrintInt(samples);
    serialPrint("\n");
    return 0;
}
