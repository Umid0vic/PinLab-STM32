#include "lab.h"

int main(void) {
    serialBegin(115200);
    char word[] = "lamp";
    word[0] = 'L';
    serialPrint(word);
    serialPrint("\n");
    return 0;
}
