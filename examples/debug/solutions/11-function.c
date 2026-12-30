#include "lab.h"

int offset(int sample, int baseline) {
    return sample - baseline;
}

int main(void) {
    serialBegin(115200);
    int zero = 100;
    int raw = 108;
    int delta = offset(raw, zero);
    serialPrintInt(delta);
    serialPrint(" counts\n");
    return 0;
}
