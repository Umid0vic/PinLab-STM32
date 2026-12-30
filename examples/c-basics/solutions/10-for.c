#include "lab.h"

int main(void) {
    serialBegin(115200);
    int total = 0;
    for (int n = 2; n <= 8; n = n + 2) {
        total = total + n;
    }
    serialPrintInt(total);
    serialPrint("\n");
    return 0;
}
