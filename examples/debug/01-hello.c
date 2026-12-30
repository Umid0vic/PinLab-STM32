#include "lab.h"

int main(void) {
    serialBegin(115200);
    serialPrint("Tap ""Start"" to begin\n");
    return 0;
}
