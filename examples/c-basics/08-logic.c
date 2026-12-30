#include "lab.h"

int main(void) {
    serialBegin(115200);
    int light = 70;
    int motion = 1;
    if (light < 30 && motion == 1) {
        serialPrint("Lamp on\n");
    } else {
        serialPrint("Lamp off\n");
    }
    return 0;
}
