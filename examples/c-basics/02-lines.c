#include "lab.h"

int main(void) {
    serialBegin(115200);
    // Tell the operator what happened.
    serialPrint("Power");
    serialPrint(" on\n");
    serialPrint("Ready\n");
    return 0;
}
