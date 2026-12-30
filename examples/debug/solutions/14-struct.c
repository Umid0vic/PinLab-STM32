#include "lab.h"

struct Sample {
    int channel;
    int value;
};

int main(void) {
    serialBegin(115200);
    struct Sample live = {2, 12};
    struct Sample saved = live;
    live.value = 19;

    serialPrint("CH");
    serialPrintInt(saved.channel);
    serialPrint(" = ");
    serialPrintInt(saved.value);
    serialPrint("\n");
    return 0;
}
