#include "lab.h"

int main(void) {
    serialBegin(115200);
    serialPrint("Hello, C!\n");
    return 0;
}
