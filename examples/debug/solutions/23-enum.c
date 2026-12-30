#include "lab.h"

enum Mode { READY, FAILED };

int main(void) {
    serialBegin(115200);
    enum Mode mode = READY;
    switch (mode) {
    case READY:
        serialPrint("Green\n");
        break;
    case FAILED:
        serialPrint("Red\n");
        break;
    }
    return 0;
}
