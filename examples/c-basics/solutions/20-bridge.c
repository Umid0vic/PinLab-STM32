#include "lab.h"

struct Output {
    unsigned pin;
    unsigned level;
};

void apply(struct Output *cfg) {
    pinMode(cfg->pin, OUTPUT);
    digitalWrite(cfg->pin, cfg->level);
    serialPrint("Level ");
    serialPrintInt(digitalRead(cfg->pin));
    serialPrint("\n");
}

int main(void) {
    serialBegin(115200);
    struct Output lamp = {PB0, HIGH};
    apply(&lamp);
    lamp.level = LOW;
    apply(&lamp);
    lamp.level = HIGH;
    apply(&lamp);
    return 0;
}
