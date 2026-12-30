#include "lab.h"

int main(void) {
    serialBegin(115200);
    int count = 3;
    serialPrintInt(count);
    serialPrint("\n");

    count = count + 2;
    serialPrintInt(count);
    serialPrint("\n");
    return 0;
}
