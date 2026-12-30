#include "lab.h"

int main(void) {
    serialBegin(115200);
    char ring[] = {'R', 'M', 'A'};
    int readAt = 2;
    for (int i = 0; i < 3; i++) {
        serialWrite(ring[readAt]);
        readAt = (readAt + 1) % 3;
    }
    serialPrint("\n");
    return 0;
}
