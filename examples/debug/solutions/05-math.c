#include "lab.h"

int main(void) {
    serialBegin(115200);
    int pulse = 4;
    int pause = 6;
    int cycles = 3;
    int duration = (pulse + pause) * cycles;
    serialPrintInt(duration);
    serialPrint(" ms\n");
    return 0;
}
