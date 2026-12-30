#ifndef LAB_H
#define LAB_H

#include <stdint.h>
#include <stdbool.h>
#include <stddef.h>

/* Lab helpers. The chip starts on HSI, an 8 MHz internal oscillator. */
#define F_CPU 8000000UL
#define LED_BUILTIN PC13
enum {
    PA0, PA1, PA2, PA3, PA4, PA5, PA6, PA7, PA8, PA9, PA10, PA11, PA12, PA13, PA14, PA15,
    PB0, PB1, PB2, PB3, PB4, PB5, PB6, PB7, PB8, PB9, PB10, PB11, PB12, PB13, PB14, PB15,
    PC13 = 45, PC14, PC15
};

enum { LOW = 0, HIGH = 1 };
enum { INPUT = 0, OUTPUT, INPUT_PULLUP, INPUT_PULLDOWN, INPUT_ANALOG, OUTPUT_AF };

void pinMode(unsigned pin, unsigned mode);
void digitalWrite(unsigned pin, unsigned level);
int digitalRead(unsigned pin);
int analogRead(unsigned pin);                 /* PA0–PA7 and PB0–PB1, 12 bits. Other pins return -1. */
void pwmWrite(unsigned pin, int percent);     /* PB0 TIM3 channel 3, 0 to 100 */
int distanceCm(void);                         /* HC-SR04 on PB6 and PB7, -1 if timed out */

void serialBegin(unsigned baud);
void serialWrite(char c);
void serialPrint(const char *text);
void serialPrintInt(int number);
int serialRead(void);                         /* One unsigned byte, -1 when empty */

void delay(uint32_t ms);
void delayUs(uint32_t us);
uint32_t millis(void);
uint32_t micros(void);

/* Register layout and addresses for the modeled STM32F103 peripherals. */
typedef struct {
    volatile uint32_t CR, CFGR, CIR, APB2RSTR, APB1RSTR, AHBENR, APB2ENR, APB1ENR, BDCR, CSR;
} RCC_TypeDef;
typedef struct {
    volatile uint32_t CRL, CRH, IDR, ODR, BSRR, BRR, LCKR;
} GPIO_TypeDef;
typedef struct {
    volatile uint32_t SR, CR1, CR2, SMPR1, SMPR2, JOFR1, JOFR2, JOFR3, JOFR4, HTR,
                      LTR, SQR1, SQR2, SQR3, JSQR, JDR1, JDR2, JDR3, JDR4, DR;
} ADC_TypeDef;
typedef struct {
    volatile uint32_t SR, DR, BRR, CR1, CR2, CR3, GTPR;
} USART_TypeDef;
typedef struct {
    volatile uint32_t CR1, CR2, SMCR, DIER, SR, EGR, CCMR1, CCMR2, CCER,
                      CNT, PSC, ARR, RCR, CCR1, CCR2, CCR3, CCR4, BDTR, DCR, DMAR;
} TIM_TypeDef;
typedef struct {
    volatile uint32_t CTRL, LOAD, VAL, CALIB;
} SysTick_Type;

#define RCC     ((RCC_TypeDef *)     0x40021000UL)
#define GPIOA   ((GPIO_TypeDef *)    0x40010800UL)
#define GPIOB   ((GPIO_TypeDef *)    0x40010C00UL)
#define GPIOC   ((GPIO_TypeDef *)    0x40011000UL)
#define USART1  ((USART_TypeDef *)   0x40013800UL)
#define ADC1    ((ADC_TypeDef *)     0x40012400UL)
#define TIM3    ((TIM_TypeDef *)     0x40000400UL)
#define SysTick ((SysTick_Type *)    0xE000E010UL)
#define RCC_APB2ENR_AFIOEN    (1U << 0)
#define RCC_APB2ENR_IOPAEN    (1U << 2)
#define RCC_APB2ENR_IOPBEN    (1U << 3)
#define RCC_APB2ENR_IOPCEN    (1U << 4)
#define RCC_APB2ENR_ADC1EN    (1U << 9)
#define RCC_APB2ENR_USART1EN  (1U << 14)
#define RCC_APB1ENR_TIM3EN    (1U << 1)
#define ADC_CR2_ADON          (1U << 0)
#define ADC_CR2_SWSTART       (1U << 22)
#define ADC_SR_EOC            (1U << 1)
#define USART_CR1_UE          (1U << 13)
#define USART_CR1_TE          (1U << 3)
#define USART_CR1_RE          (1U << 2)
#define USART_SR_RXNE         (1U << 5)
#define USART_SR_TC           (1U << 6)
#define USART_SR_TXE          (1U << 7)
#define TIM_CR1_CEN           (1U << 0)
#define TIM_CCER_CC3E         (1U << 8)
#define SysTick_CTRL_ENABLE_Msk     (1U << 0)
#define SysTick_CTRL_TICKINT_Msk    (1U << 1)
#define SysTick_CTRL_CLKSOURCE_Msk  (1U << 2)
#define SysTick_CTRL_COUNTFLAG_Msk  (1U << 16)

#endif
