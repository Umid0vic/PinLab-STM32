#include "lab.h"

int main(void) {
    serialBegin(115200);
    int total = 0;
    for (int n = 1; n <= 4; n = n + 1) {
        total = total + n;
    }
    serialPrintInt(total);
    serialPrint("\n");
    return 0;
}
