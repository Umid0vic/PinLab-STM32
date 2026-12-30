#include "lab.h"

int main(void) {
    serialBegin(115200);
    int readings = 3;
    int bytes = 4;
    int label = 2;
    int total = readings * (bytes + label);

    serialPrintInt(total);
    serialPrint(" bytes\n");
    return 0;
}
