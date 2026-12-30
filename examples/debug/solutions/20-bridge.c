#include "lab.h"

struct Lamp {
    unsigned pin;
    unsigned on_level;
};

void turn_on(struct Lamp *lamp) {
    pinMode(lamp->pin, OUTPUT);
    digitalWrite(lamp->pin, lamp->on_level);
}

int main(void) {
    serialBegin(115200);
    struct Lamp red = {PB0, HIGH};
    struct Lamp green = {PC13, LOW};
    turn_on(&red);
    turn_on(&green);

    serialPrint("PB0 ");
    serialPrintInt(digitalRead(PB0));
    serialPrint("\nPC13 ");
    serialPrintInt(digitalRead(PC13));
    serialPrint("\n");
    return 0;
}
