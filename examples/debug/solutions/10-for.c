#include "lab.h"

int main(void) {
    serialBegin(115200);
    int settings = 1;
    for (int i = 0; i < 4; i = i + 1) {
        settings = settings * 2;
    }
    serialPrintInt(settings);
    serialPrint(" settings\n");
    return 0;
}
