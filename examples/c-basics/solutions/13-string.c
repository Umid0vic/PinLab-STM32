#include "lab.h"

int main(void) {
    serialBegin(115200);
    char word[] = "lamp";
    word[0] = 'L';
    word[1] = 'A';
    word[2] = 'M';
    word[3] = 'P';
    serialPrint(word);
    serialPrint("\n");
    return 0;
}
