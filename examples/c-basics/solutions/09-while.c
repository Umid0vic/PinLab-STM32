#include "lab.h"

int main(void) {
    serialBegin(115200);
    int left = 6;
    while (left > 0) {
        serialPrintInt(left);
        serialPrint("\n");
        left = left - 2;
    }
    serialPrint("Go!\n");
    return 0;
}
