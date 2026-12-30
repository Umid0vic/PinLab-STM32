#include "lab.h"

void add_one(int *p) {
    *p = *p + 1;
}

int main(void) {
    serialBegin(115200);
    int count = 7;
    add_one(&count);
    add_one(&count);
    add_one(&count);
    serialPrintInt(count);
    serialPrint("\n");
    return 0;
}
