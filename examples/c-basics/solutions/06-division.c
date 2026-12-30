#include "lab.h"

int main(void) {
    serialBegin(115200);
    int seconds = 9 * 60 + 7;
    int minutes = seconds / 60;
    int left = seconds % 60;

    serialPrintInt(minutes);
    serialPrint(" min ");
    serialPrintInt(left);
    serialPrint(" s\n");
    return 0;
}
