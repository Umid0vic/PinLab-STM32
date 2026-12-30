#include "lab.h"

int to_seconds(int minutes) {
    return minutes * 60;
}

int main(void) {
    serialBegin(115200);
    int time = to_seconds(2);
    serialPrintInt(time);
    serialPrint(" s\n");
    return 0;
}
