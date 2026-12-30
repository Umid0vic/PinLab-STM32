#include "lab.h"

int main(void) {
    pinMode(PB0, OUTPUT);
    serialBegin(115200);
    serialPrint("Send 1 for on, 0 for off\n");

    while (1) {
        int ch = serialRead();
        if (ch == '1') {
            digitalWrite(PB0, HIGH);
            serialPrint("LED on\n");
        } else if (ch == '0') {
            digitalWrite(PB0, LOW);
            serialPrint("LED off\n");
        }
        delay(10);
    }
}
