#include "lab.h"

int corrected(int raw, int trim) {
    return raw - trim;
}

int main(void) {
    serialBegin(115200);
    int level = corrected(42, 7);
    serialPrintInt(level);
    serialPrint("\n");
    return 0;
}
