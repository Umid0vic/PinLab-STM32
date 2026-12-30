#include "lab.h"

int lowBattery(int mv) {
    return mv <= 3300;
}

struct Test {
    int mv;
    int expected;
};

int main(void) {
    serialBegin(115200);
    struct Test tests[] = {
        {3299, 1},
        {3300, 1},
        {3301, 0}
    };

    for (int i = 0; i < 3; i++) {
        int actual = lowBattery(tests[i].mv);
        serialPrintInt(tests[i].mv);
        if (actual == tests[i].expected) {
            serialPrint(" pass\n");
        } else {
            serialPrint(" FAIL\n");
        }
    }
    return 0;
}
