#include "lab.h"

#define SLOTS 4
char buffer[SLOTS];
int readAt = 0;
int writeAt = 0;

int enqueue(char byte) {
    int next = (writeAt + 1) % SLOTS;
    if (next == readAt) {
        return 0;
    }
    buffer[writeAt] = byte;
    writeAt = next;
    return 1;
}

int sendOne(void) {
    if (readAt == writeAt) {
        return 0;
    }
    serialWrite(buffer[readAt]);
    readAt = (readAt + 1) % SLOTS;
    return 1;
}

int main(void) {
    serialBegin(115200);
    enqueue('P');
    enqueue('O');
    enqueue('W');
    sendOne();
    enqueue('E');
    sendOne();
    int ok = enqueue('R');

    while (sendOne()) {
        // Keep sending until the queue is empty.
    }
    serialPrint("\n");
    if (ok == 0) {
        serialPrint("Queue full\n");
    }
    return 0;
}
