#include "lab.h"

void report(int degrees) {
    static int previous = 0;
    int change = degrees - previous;
    previous = degrees;
    serialPrintInt(change);
    serialPrint("\n");
}

int main(void) {
    serialBegin(115200);
    report(20);
    report(23);
    report(21);
    return 0;
}
