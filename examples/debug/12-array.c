#include "lab.h"

int main(void) {
    serialBegin(115200);
    int samples[] = {17, 26, 31};
    int count = sizeof samples;
    serialPrintInt(count);
    serialPrint(" readings\n");
    return 0;
}
