#include "lab.h"

int main(void) {
    serialBegin(115200);
    serialPrint("1 Load\n");
    // serialPrint("2 Check\n");
    serialPrint("3 Run\n");
    return 0;
}
