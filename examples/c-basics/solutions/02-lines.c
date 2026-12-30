#include "lab.h"

int main(void) {
    serialBegin(115200);
    // Tell the operator what happened.
    serialPrint("Ready\n");
    serialPrint("Power");
    serialPrint(" on\n");
    return 0;
}
