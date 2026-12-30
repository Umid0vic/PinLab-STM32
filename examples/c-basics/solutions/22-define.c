#include "lab.h"

#define SHOW_RAW 1

int main(void) {
    serialBegin(115200);
    const int limit = 2000;
    int raw = analogRead(PA0);
#if SHOW_RAW
    serialPrint("Raw ");
    serialPrintInt(raw);
    serialPrint("\n");
#endif
    if (raw >= limit) {
        serialPrint("Warning\n");
    } else {
        serialPrint("Normal\n");
    }
    return 0;
}
