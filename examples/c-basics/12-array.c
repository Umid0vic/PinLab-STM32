#include "lab.h"

int main(void) {
    serialBegin(115200);
    int readings[4] = {19, 21, 20, 24};
    int sum = 0;
    for (int i = 0; i < 4; i = i + 1) {
        sum = sum + readings[i];
    }
    int average = sum / 4;
    serialPrintInt(average);
    serialPrint(" C\n");
    return 0;
}
