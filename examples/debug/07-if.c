#include "lab.h"

int main(void) {
    serialBegin(115200);
    int stored = 347;
    int received = 348;
    if (received >= stored) {
        serialPrint("Open\n");
    } else {
        serialPrint("Locked\n");
    }
    return 0;
}
