#include "lab.h"

int main(void) {
    serialBegin(115200);

    while (1) {
        unsigned raw = analogRead(PA0);
        unsigned level;

        __asm__ volatile (
            "lsrs %0, %1, #8"
            : "=r" (level)
            : "r" (raw)
            : "cc"
        );

        serialPrint("Level: ");
        serialPrintInt(level);
        serialPrint("\n");
        delay(250);
    }
}
