#include "lab.h"

int main(void) {
    serialBegin(115200);
    serialPrint("Hello, STM32!\n");
    return 0;
}
