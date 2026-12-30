#include "lab.h"

int valid(int code) {
    return code >= 0 && code <= 4096;
}

int main(void) {
    serialBegin(115200);
    int codes[] = {-1, 0, 4095, 4096};
    for (int i = 0; i < 4; i++) {
        serialPrintInt(codes[i]);
        serialPrint(valid(codes[i]) ? " valid\n" : " invalid\n");
    }
    return 0;
}
