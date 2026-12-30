#include "lab.h"

extern unsigned _stack_top, _sdata, _sidata, _edata, _sbss, _ebss;
extern int main(void);
void Reset_Handler(void);
void __attribute__((weak)) SysTick_Handler(void) {}

__attribute__((section(".isr_vector"), used))
const uintptr_t vectors[16] = {
    [0] = (uintptr_t)&_stack_top,
    [1] = (uintptr_t)Reset_Handler,
    [15] = (uintptr_t)SysTick_Handler
};

void Reset_Handler(void) {
    unsigned *src = &_sidata;
    for (unsigned *p = &_sdata; p < &_edata; p++) *p = *src++;
    for (unsigned *p = &_sbss; p < &_ebss; p++) *p = 0;
    main();
    __asm__ volatile ("svc #0"); /* Signal that main has returned. */
    for (;;) {}
}

/* Each GPIO has four configuration bits, split between CRL and CRH. */
static GPIO_TypeDef *port(unsigned pin) {
    return (GPIO_TypeDef *)((uintptr_t)GPIOA + (pin >> 4) * 0x400);
}
void pinMode(unsigned pin, unsigned mode) {
    if (pin > PC15 || mode > OUTPUT_AF) return;
    static const unsigned modes[] = {4, 2, 8, 8, 0, 10};
    RCC->APB2ENR |= RCC_APB2ENR_IOPAEN << (pin >> 4);
    GPIO_TypeDef *gpio = port(pin);
    volatile uint32_t *cr = (pin & 8) ? &gpio->CRH : &gpio->CRL;
    unsigned shift = 4 * (pin & 7);
    *cr = (*cr & ~(15U << shift)) | (modes[mode] << shift);
    if (mode == INPUT_PULLUP || mode == INPUT_PULLDOWN) digitalWrite(pin, mode == INPUT_PULLUP);
}
void digitalWrite(unsigned pin, unsigned level) {
    if (pin <= PC15) port(pin)->BSRR = 1U << ((pin & 15) + (level ? 0 : 16));
}
int digitalRead(unsigned pin) {
    return pin <= PC15 ? (int)((port(pin)->IDR >> (pin & 15)) & 1U) : LOW;
}
int analogRead(unsigned pin) {
    if (pin > PA7 && pin != PB0 && pin != PB1) return -1;
    pinMode(pin, INPUT_ANALOG);
    RCC->APB2ENR |= RCC_APB2ENR_ADC1EN;
    ADC1->SQR3 = pin >= PB0 ? pin - PB0 + 8 : pin;
    ADC1->CR2 = ADC_CR2_ADON | (7U << 17) | (1U << 20);
    ADC1->CR2 |= ADC_CR2_SWSTART;
    while (!(ADC1->SR & ADC_SR_EOC)) {}
    return (int)ADC1->DR;
}
void pwmWrite(unsigned pin, int percent) {
    if (pin != PB0) return;
    if (percent < 0) percent = 0;
    if (percent > 100) percent = 100;
    pinMode(PB0, OUTPUT_AF);
    RCC->APB1ENR |= RCC_APB1ENR_TIM3EN;
    TIM3->PSC = 79;  /* 8 MHz / 80 / 100 = 1 kHz */
    TIM3->ARR = 99;
    TIM3->CCMR2 = 6U << 4;  /* PWM mode 1 */
    TIM3->CCR3 = (unsigned)percent;
    TIM3->CCER |= TIM_CCER_CC3E;
    TIM3->CR1 |= TIM_CR1_CEN;
}

int distanceCm(void) {
    pinMode(PB6, OUTPUT);
    pinMode(PB7, INPUT);
    digitalWrite(PB6, LOW);
    delayUs(2);
    digitalWrite(PB6, HIGH);
    delayUs(10);
    digitalWrite(PB6, LOW);
    uint32_t start = micros();
    while (!digitalRead(PB7)) {
        if (micros() - start > 30000) return -1;
        delayUs(10);
    }
    start = micros();
    while (digitalRead(PB7)) {
        if (micros() - start > 30000) return -1;
        delayUs(20);
    }
    return (int)((micros() - start + 29) / 58);
}

void serialBegin(unsigned baud) {
    if (!baud) return;
    RCC->APB2ENR |= RCC_APB2ENR_USART1EN;
    pinMode(PA9, OUTPUT_AF);
    pinMode(PA10, INPUT);
    USART1->BRR = (F_CPU + baud / 2) / baud;
    USART1->CR1 = USART_CR1_UE | USART_CR1_TE | USART_CR1_RE;
}
void serialWrite(char c) {
    while (!(USART1->SR & USART_SR_TXE)) {}
    USART1->DR = (unsigned char)c;
}
void serialPrint(const char *text) {
    while (*text) serialWrite(*text++);
}
void serialPrintInt(int number) {
    unsigned magnitude = (unsigned)number;
    if (number < 0) {
        serialWrite('-');
        magnitude = 0U - magnitude;
    }
    char digits[10];
    int i = 0;
    do {
        digits[i++] = (char)('0' + magnitude % 10);
        magnitude /= 10;
    } while (magnitude);
    while (i) serialWrite(digits[--i]);
}
int serialRead(void) {
    return (USART1->SR & USART_SR_RXNE) ? (int)(USART1->DR & 255U) : -1;
}

/* Simulator services. The immediate selects a virtual clock operation.
 * Delays suspend execution, keeping the simulated board responsive. */
void delayUs(uint32_t us) {
    register uint32_t n __asm__("r0") = us;
    __asm__ volatile ("svc #1" : "+r"(n) :: "memory");
}
void delay(uint32_t ms) {
    register uint32_t n __asm__("r0") = ms;
    __asm__ volatile ("svc #2" : "+r"(n) :: "memory");
}
uint32_t micros(void) { return *(volatile uint32_t *)0x4002F000UL; }
uint32_t millis(void) { return *(volatile uint32_t *)0x4002F004UL; }

/* ARM EABI memory routines for local arrays and structure assignments.
 * Volatile accesses keep the optimizer from replacing loops with recursive
 * compiler-generated memcpy or memset calls. */
void __aeabi_memcpy(void *dst, const void *src, size_t count) {
    volatile uint8_t *d = dst;
    const uint8_t *s = src;
    for (size_t i = 0; i < count; i++) d[i] = s[i];
}
void __aeabi_memmove(void *dst, const void *src, size_t count) {
    volatile uint8_t *d = dst;
    const uint8_t *s = src;
    if ((uintptr_t)dst <= (uintptr_t)src) {
        __aeabi_memcpy(dst, src, count);
    } else {
        while (count) {
            --count;
            d[count] = s[count];
        }
    }
}
void __aeabi_memset(void *dst, size_t count, int value) {
    volatile uint8_t *d = dst;
    for (size_t i = 0; i < count; i++) d[i] = (uint8_t)value;
}
void __aeabi_memclr(void *dst, size_t count) {
    __aeabi_memset(dst, count, 0);
}

#define ALIGNED_VARIANTS(fn) \
    extern __typeof__(fn) fn##4 __attribute__((alias(#fn))); \
    extern __typeof__(fn) fn##8 __attribute__((alias(#fn)))
ALIGNED_VARIANTS(__aeabi_memcpy);
ALIGNED_VARIANTS(__aeabi_memmove);
ALIGNED_VARIANTS(__aeabi_memset);
ALIGNED_VARIANTS(__aeabi_memclr);
