#include "lab.h"

int main(void) {
    // Enable the port B clock.
    RCC->APB2ENR |= RCC_APB2ENR_IOPBEN;

    // PB0: push-pull output, 2 MHz mode.
    GPIOB->CRL = (GPIOB->CRL & ~0xFu) | 2u;

    while (1) {
        GPIOB->BSRR = 1u << 0;
        delay(500);
        GPIOB->BSRR = 1u << 16;
        delay(500);
    }
}
