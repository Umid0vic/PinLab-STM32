#include "lab.h"

enum Phase { SLEEP, MEASURE, SEND };

int main(void) {
    serialBegin(115200);
    enum Phase state = SLEEP;
    for (int step = 0; step < 4; step++) {
        switch (state) {
        case SLEEP:
            serialPrint("Sleep\n");
            state = MEASURE;
            break;
        case MEASURE:
            serialPrint("Measure\n");
            state = SEND;
            break;
        case SEND:
            serialPrint("Send\n");
            state = SLEEP;
            break;
        }
    }
    return 0;
}
