#include "lab.h"

int main(void) {
    serialBegin(115200);
    int remote = 1;
    int local = 0;
    int armed = 0;
    if ((remote || local) && armed) {
        serialPrint("Start\n");
    } else {
        serialPrint("Idle\n");
    }
    return 0;
}
