#include "lab.h"

int main(void) {
    serialBegin(115200);
    int first = 3;
    int next = first + 1;
    serialPrint("A ");
    serialPrintInt(first);
    serialPrint(" B ");
    serialPrintInt(next);
    serialPrint("\n");
    return 0;
}
