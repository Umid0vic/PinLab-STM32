#include "lab.h"

int main(void) {
    serialBegin(115200);
    int bytes = 12;
    int width = 4;
    int frames = 0;
    while (bytes >= width) {
        bytes = bytes - width;
        frames = frames + 1;
    }
    serialPrintInt(frames);
    serialPrint(" frames\n");
    return 0;
}
