#include "lab.h"

int change(int current, int previous) {
    return current - previous;
}

int main(void) {
    serialBegin(115200);
    int delta = change(26, 18);
    serialPrintInt(delta);
    serialPrint("\n");
    return 0;
}
