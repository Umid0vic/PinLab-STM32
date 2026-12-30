#include "lab.h"

int to_seconds(int minutes, int extra) {
    return minutes * 60 + extra;
}

int main(void) {
    serialBegin(115200);
    int time = to_seconds(2, 15);
    serialPrintInt(time);
    serialPrint(" s\n");
    return 0;
}
