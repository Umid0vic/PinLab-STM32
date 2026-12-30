#include "lab.h"

int main(void) {
    serialBegin(115200);
    int used = 7;
    int slots = 8;
    int percent = used * 100 / slots;
    serialPrintInt(percent);
    serialPrint("%\n");
    return 0;
}
