/* Blue Pill STM32F103xB startup for freestanding C. No simulator calls. */
#include "stm32f1xx_hal.h"

extern uint32_t _stack_top, _sdata, _sidata, _edata, _sbss, _ebss;
extern int main(void);
void Reset_Handler(void);
void Default_Handler(void) { for (;;) {} }
__attribute__((noreturn, noinline)) void PinLab_Exit(void) { for (;;) {} }
__attribute__((weak)) void SysTick_Handler(void) { HAL_IncTick(); }

#define WEAK_ISR(name) void name(void) __attribute__((weak, alias("Default_Handler")));
WEAK_ISR(NMI_Handler)
WEAK_ISR(HardFault_Handler)
WEAK_ISR(MemManage_Handler)
WEAK_ISR(BusFault_Handler)
WEAK_ISR(UsageFault_Handler)
WEAK_ISR(SVC_Handler)
WEAK_ISR(DebugMon_Handler)
WEAK_ISR(PendSV_Handler)

/* NVIC external interrupts in the order defined for STM32F103xB. */
#define IRQ_LIST(X) \
    X(WWDG) X(PVD) X(TAMPER) X(RTC) X(FLASH) X(RCC) \
    X(EXTI0) X(EXTI1) X(EXTI2) X(EXTI3) X(EXTI4) \
    X(DMA1_Channel1) X(DMA1_Channel2) X(DMA1_Channel3) X(DMA1_Channel4) \
    X(DMA1_Channel5) X(DMA1_Channel6) X(DMA1_Channel7) X(ADC1_2) \
    X(USB_HP_CAN1_TX) X(USB_LP_CAN1_RX0) X(CAN1_RX1) X(CAN1_SCE) X(EXTI9_5) \
    X(TIM1_BRK) X(TIM1_UP) X(TIM1_TRG_COM) X(TIM1_CC) X(TIM2) X(TIM3) X(TIM4) \
    X(I2C1_EV) X(I2C1_ER) X(I2C2_EV) X(I2C2_ER) X(SPI1) X(SPI2) \
    X(USART1) X(USART2) X(USART3) X(EXTI15_10) X(RTC_Alarm) X(USBWakeUp)
#define DECLARE_ISR(name) WEAK_ISR(name##_IRQHandler)
IRQ_LIST(DECLARE_ISR)
#define IRQ_ENTRY(name) [16 + name##_IRQn] = (uintptr_t)name##_IRQHandler,
__attribute__((section(".isr_vector"), used))
const uintptr_t vectors[16 + 43] = {
    [0]  = (uintptr_t)&_stack_top,
    [1]  = (uintptr_t)Reset_Handler,
    [2]  = (uintptr_t)NMI_Handler,
    [3]  = (uintptr_t)HardFault_Handler,
    [4]  = (uintptr_t)MemManage_Handler,
    [5]  = (uintptr_t)BusFault_Handler,
    [6]  = (uintptr_t)UsageFault_Handler,
    [11] = (uintptr_t)SVC_Handler,
    [12] = (uintptr_t)DebugMon_Handler,
    [14] = (uintptr_t)PendSV_Handler,
    [15] = (uintptr_t)SysTick_Handler,
    IRQ_LIST(IRQ_ENTRY)
};

void Reset_Handler(void) {
    uint32_t *src = &_sidata;
    for (uint32_t *p = &_sdata; p < &_edata; p++) *p = *src++;
    for (uint32_t *p = &_sbss; p < &_ebss; p++) *p = 0;
    SystemInit();
    SystemCoreClockUpdate();  /* Synchronize CMSIS with the reset clock before HAL_Init. */
    main();
    PinLab_Exit();
}
