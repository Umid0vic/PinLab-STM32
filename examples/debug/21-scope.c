#include "lab.h"

static int samples = 0;

void record(void) {
    int samples = 0;
    samples = samples + 1;
}

int main(void) {
    serialBegin(115200);
    record();
    record();
    record();
    serialPrintInt(samples);
    serialPrint("\n");
    return 0;
}
