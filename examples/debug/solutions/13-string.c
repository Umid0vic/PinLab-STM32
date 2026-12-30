#include "lab.h"

int main(void) {
    serialBegin(115200);
    char command[] = "RESET?";
    command[5] = '\0';
    serialPrint(command);
    serialPrint("\n");
    return 0;
}
