#include "lab.h"

volatile uint32_t ticks = 0;

void SysTick_Handler(void) {
    ticks++;
    if (ticks % 50u == 0) {
        GPIOB->ODR ^= 1u;
    }
}

int main(void) {
    pinMode(PB0, OUTPUT);
    serialBegin(115200);
    SysTick->LOAD = F_CPU / 100u - 1u;
    SysTick->VAL = 0;
    SysTick->CTRL = 7u;

    while (1) {
        serialPrint("Ticks: ");
        serialPrintInt(ticks);
        serialPrint("\n");
        delay(1000);
    }
}
