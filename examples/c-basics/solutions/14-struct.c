#include "lab.h"

struct Reading {
    int temperature;
    int humidity;
};

int main(void) {
    serialBegin(115200);
    struct Reading room = {21, 53};
    serialPrintInt(room.temperature);
    serialPrint(" C\n");
    serialPrintInt(room.humidity);
    serialPrint("%\n");
    return 0;
}
