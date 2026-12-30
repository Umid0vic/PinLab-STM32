#include "lab.h"

int main(void) {
    serialBegin(115200);
    int temperature = 30;
    int limit = 30;

    if (temperature >= limit) {
        serialPrint("Hot\n");
    } else {
        serialPrint("OK\n");
    }
    return 0;
}
