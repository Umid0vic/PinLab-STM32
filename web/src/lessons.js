import { halLessons } from './halLessons.js'
// Each example is a complete main.c. The simulator and the tests load the same source.
export const lessons = [
  {
    id: 'blink',
    title: 'Blink an LED',
    topic: 'GPIO output',
    minutes: 5,
    sensor: 'none',
    description:
      'Start with one output pin. PB0 means port B, pin 0. Driving it HIGH sends current through the resistor and the red LED.',
    source: String.raw`#include "lab.h"

int main(void) {
    pinMode(PB0, OUTPUT);

    while (1) {
        digitalWrite(PB0, HIGH);
        delay(500);
        digitalWrite(PB0, LOW);
        delay(500);
    }
}
`,
    steps: [
      'Run the program. Watch the red LED turn on and off once per second.',
      'Find main, where your C code begins. pinMode runs once. The braces after while (1) enclose code that repeats forever.',
      'Change the first delay to 100 and the second to 900. Run again. The LED now gives a short flash every second.',
    ],
    challenge: 'Make the LED blink twice per second with equal on and off times.',
    hint: 'One cycle must take 500 ms. Split that time between the two delays.',
    question: 'With delays of 100 ms HIGH and 300 ms LOW, how long is a full cycle?',
    choices: ['100 ms', '400 ms', '300 ms'],
    answer: 1,
    explanation:
      'A cycle includes both states. The two waits add up to 400 ms, plus a small amount of instruction time.',
  },
  {
    id: 'button',
    title: 'Read a button',
    topic: 'GPIO input',
    minutes: 6,
    sensor: 'button',
    description:
      'A digital input reports HIGH or LOW. The simulated button drives PA1 HIGH when pressed and LOW when released.',
    source: String.raw`#include "lab.h"

int main(void) {
    pinMode(PA1, INPUT);
    pinMode(PB0, OUTPUT);

    while (1) {
        int pressed = digitalRead(PA1);
        digitalWrite(PB0, pressed);
        delay(10);
    }
}
`,
    steps: [
      'Press and hold the button while the program runs. Release it and watch the LED.',
      'Trace one pass through the loop. The integer pressed stores a sample from PA1, then digitalWrite copies it to PB0.',
      'Increase the delay to 1000 ms. Try several short presses. A press that begins and ends between samples is missed.',
    ],
    challenge: 'Turn the LED off while the button is pressed and on when it is released.',
    hint: 'Restore the 10 ms delay. In C, !pressed inverts a logical value.',
    question: 'Which change makes the program check the button more often?',
    choices: ['Set PA1 to OUTPUT', 'Read PB0 instead', 'Reduce the delay'],
    answer: 2,
    explanation:
      'This loop polls the input. A shorter wait between reads reduces the time before it notices a change.',
  },
  {
    id: 'uart',
    title: 'Send serial commands',
    topic: 'UART',
    minutes: 8,
    sensor: 'none',
    description:
      'Use USART1 as a two-way text channel. The STM32 receives bytes on PA10 and transmits replies on PA9.',
    source: String.raw`#include "lab.h"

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
`,
    steps: [
      'Run the program and open the serial monitor. Send 1, then 0, and compare the replies with the LED.',
      'Send 10 in one message. The program processes one byte per loop, so both commands take effect in order.',
      'Send x. The program ignores unknown characters, line endings and the value −1 returned when no byte is available.',
    ],
    challenge: 'Add a command that replies with a short help message when you send a question mark.',
    hint: "Add another else if block for ch == '?' and reuse the startup message.",
    question: "Why does the program compare ch to '1'?",
    choices: [
      'The terminal sends a character',
      'The UART accepts only bits',
      'The quotes set the baud rate',
    ],
    answer: 0,
    explanation:
      "The digit '1' has ASCII value 49. Comparing ch to the integer 1 would test for a different byte.",
  },
  {
    id: 'pot',
    title: 'Measure a voltage',
    topic: '12-bit ADC',
    minutes: 8,
    sensor: 'pot',
    description:
      'A potentiometer supplies a variable voltage to PA0. The analog-to-digital converter assigns one of 4096 possible codes to each sample.',
    source: String.raw`#include "lab.h"

int main(void) {
    serialBegin(115200);

    while (1) {
        int raw = analogRead(PA0);
        int mv = (raw * 3300 + 2047) / 4095;

        serialPrint("ADC: ");
        serialPrintInt(raw);
        serialPrint("  |  mV: ");
        serialPrintInt(mv);
        serialPrint("\n");
        delay(250);
    }
}
`,
    steps: [
      'Move the potentiometer from 0% to 100%. The serial monitor should show codes from 0 to 4095 and voltages from 0 to 3300 mV.',
      'Try 50%. Half of the simulated 3.3 V reference is 1650 mV. Compare that estimate to the measured voltage.',
      'Inspect the formula. Integer division drops the remainder. Adding half the divisor before dividing rounds the result to the nearest millivolt.',
    ],
    challenge: 'Print the knob position as a rounded percentage beside the voltage.',
    hint: 'Use the same scaling formula with 100 in place of 3300. Multiply before dividing.',
    question: 'What is the largest unsigned sample from a 12-bit ADC?',
    choices: ['1023', '4095', '4096'],
    answer: 1,
    explanation:
      'Twelve bits encode 2¹² distinct values. Counting from zero makes 4095 the highest code.',
  },
  {
    id: 'light',
    title: 'Automatic night light',
    topic: 'ADC threshold',
    minutes: 7,
    sensor: 'light',
    description:
      'Turn on a lamp when the room gets dark. The simulated light sensor produces a higher voltage on PA0 as the light level rises.',
    source: String.raw`#include "lab.h"

int main(void) {
    pinMode(PB0, OUTPUT);
    serialBegin(115200);

    while (1) {
        int raw = analogRead(PA0);
        int light = (raw * 100 + 2047) / 4095;
        int on = light < 40;

        digitalWrite(PB0, on);

        serialPrint("Light: ");
        serialPrintInt(light);
        serialPrint("%  |  LED: ");
        serialPrint(on ? "ON\n" : "OFF\n");
        delay(500);
    }
}
`,
    steps: [
      'Run the code and move the light level below 40%. Check that the red LED lights and the serial monitor reports ON.',
      'Compare 39%, 40% and 41%. The comparison light < 40 gives 1 when true and 0 when false. PB0 receives that exact value.',
      'analogRead returns a value from 0 to 4095. Multiplying by 100 sets the scale. Adding 2047 before integer division rounds to the nearest percent. The simulated sensor uses a linear scale. A real photoresistor needs calibration.',
    ],
    challenge: 'Make the LED switch on at 60% light or lower, including exactly 60%.',
    hint: 'Change both the threshold and the comparison operator. Use <= to include the boundary.',
    question: 'With the original code, what does the LED do at exactly 40%?',
    choices: ['Turns on', 'Blinks', 'Turns off'],
    answer: 2,
    explanation:
      'The condition is strictly less than 40. At 40 the comparison returns 0, so PB0 goes LOW.',
  },
  {
    id: 'temp',
    title: 'Build a temperature alarm',
    topic: 'Sensor calibration',
    minutes: 9,
    sensor: 'temp',
    description:
      'The TMP36 outputs 500 mV at 0 °C and rises 10 mV per degree. Use that offset and slope to interpret samples from PA0.',
    source: String.raw`#include "lab.h"

int main(void) {
    pinMode(PB0, OUTPUT);
    serialBegin(115200);

    while (1) {
        int raw = analogRead(PA0);
        int mv = (raw * 3300 + 2047) / 4095;
        int delta = mv - 500;
        int rounding = delta < 0 ? -5 : 5;
        int c = (delta + rounding) / 10;

        digitalWrite(PB0, c >= 30);
        serialPrint("Temperature: ");
        serialPrintInt(c);
        serialPrint(" C\n");
        delay(500);
    }
}
`,
    steps: [
      'Set the temperature to 25 °C. The sensor produces 750 mV. Subtracting 500 leaves 250 mV, equal to 25 degrees.',
      'Move from 29 °C to 30 °C and observe PB0. The alarm compares the rounded temperature with an inclusive limit.',
      'Inspect the expression for c. Adding 5 for positive values and subtracting 5 for negative values rounds to the nearest whole degree before C truncates the division.',
    ],
    challenge: 'Make the alarm indicate temperatures outside the safe range of 18 through 26 °C.',
    hint: 'Combine c < 18 and c > 26 using the logical OR operator ||.',
    question: 'What temperature corresponds to 900 mV?',
    choices: ['40 °C', '90 °C', '14 °C'],
    answer: 0,
    explanation: 'Subtract the 500 mV offset and divide the remaining 400 mV by 10 mV per degree.',
  },
  {
    id: 'pwm',
    title: 'Dim an LED',
    topic: 'Timer PWM',
    minutes: 8,
    sensor: 'pot',
    description:
      'Use a timer to pulse PB0 rapidly. Duty cycle is the percentage of each period that the output stays HIGH. It controls the average power delivered to the LED.',
    source: String.raw`#include "lab.h"

int main(void) {
    serialBegin(115200);

    while (1) {
        int raw = analogRead(PA0);
        int duty = (raw * 100 + 2047) / 4095;
        pwmWrite(PB0, duty);

        serialPrint("Duty: ");
        serialPrintInt(duty);
        serialPrint("%\n");
        delay(100);
    }
}
`,
    steps: [
      'Move the knob to 0%, 50% and 100%. Compare the reported duty cycle with the brightness of the LED.',
      'Find pwmWrite. It configures timer 3, channel 3 on PB0. The timer keeps generating pulses between calls.',
      'Increase the delay to 1000 ms. Notice how slowly the knob setting now reaches the LED. The loop controls the update rate.',
    ],
    challenge:
      'Reverse the control so that turning the knob up dims the LED. Keep the printed duty cycle accurate.',
    hint: 'Insert duty = 100 - duty immediately before pwmWrite.',
    question: 'At 25% duty, how long is PB0 HIGH in a 4 ms period?',
    choices: ['3 ms', '1 ms', '0.25 ms'],
    answer: 1,
    explanation: 'Multiply the period by the duty fraction. A quarter of 4 ms is 1 ms.',
  },
  {
    id: 'motion',
    title: 'Count motion events',
    topic: 'Edge detection',
    minutes: 9,
    sensor: 'motion',
    description:
      'A PIR sensor may hold its output HIGH for many samples. Count a new event only when PA2 changes from LOW to HIGH. This transition is called a rising edge.',
    source: String.raw`#include "lab.h"

int main(void) {
    pinMode(PA2, INPUT);
    pinMode(PB0, OUTPUT);
    serialBegin(115200);
    int previous = LOW;
    int count = 0;

    while (1) {
        int now = digitalRead(PA2);
        if (now && !previous) {
            count++;
            serialPrint("Motion events: ");
            serialPrintInt(count);
            serialPrint("\n");
        }
        digitalWrite(PB0, now);
        previous = now;
        delay(20);
    }
}
`,
    steps: [
      'Activate motion and leave it active. The LED follows the current input while the counter increases only once.',
      'Clear motion and activate it again. The new rising edge adds one to the count.',
      'Find previous outside the loop. The assignment near the end saves this sample so the next pass can detect a change.',
    ],
    challenge: 'Report an event when motion ends instead of when it begins.',
    hint: 'A falling edge has a LOW current sample and a HIGH previous sample. Try !now && previous.',
    question: 'Starting LOW, how many rising edges occur in LOW, HIGH, HIGH, LOW, HIGH?',
    choices: ['Three', 'One', 'Two'],
    answer: 2,
    explanation:
      'The second and fifth samples start a HIGH interval. The third sample continues the first interval.',
  },
  {
    id: 'distance',
    title: 'Build a parking sensor',
    topic: 'Pulse timing',
    minutes: 8,
    sensor: 'distance',
    description:
      'An HC-SR04 measures a sound pulse’s round trip. distanceCm sends a trigger on PB6 and converts the echo pulse width on PB7 to centimeters.',
    source: String.raw`#include "lab.h"

int main(void) {
    pinMode(PB0, OUTPUT);
    serialBegin(115200);

    while (1) {
        int cm = distanceCm();
        int close = cm > 0 && cm <= 30;
        digitalWrite(PB0, close);

        serialPrint("Distance: ");
        serialPrintInt(cm);
        serialPrint(" cm\n");
        delay(200);
    }
}
`,
    steps: [
      'Move the obstacle from 100 cm to 20 cm. The LED warns when a valid measurement is at most 30 cm.',
      'At room temperature sound takes about 58 microseconds per centimeter of measured range, including the return trip. Predict the echo duration at 100 cm.',
      'Compare cm > 0 with the upper limit. A missing echo must never be treated as an object touching the sensor. On real hardware, check the 5 V echo level before wiring it to a 3.3 V input.',
    ],
    challenge: 'Use PWM to make the LED brighter as an object approaches from 100 cm.',
    hint: 'Replace digitalWrite with pwmWrite. For a valid range below 100 cm use 100 - cm as duty. Otherwise use zero.',
    question: 'An echo stays HIGH for 2900 microseconds. What is the approximate range?',
    choices: ['50 cm', '100 cm', '25 cm'],
    answer: 0,
    explanation:
      'Divide 2900 by 58 to get 50 cm. The factor 58 already accounts for travel in both directions.',
  },
  {
    id: 'timing',
    title: 'Run two jobs in one loop',
    topic: 'Elapsed time',
    minutes: 10,
    sensor: 'button',
    description:
      'Keep reading a button while the onboard LED blinks. A timestamp lets the loop check whether a job is due and continue with other work in the meantime.',
    source: String.raw`#include "lab.h"
#include <stdint.h>

int main(void) {
    pinMode(PA1, INPUT);
    pinMode(PB0, OUTPUT);
    pinMode(PC13, OUTPUT);
    uint32_t last = millis();
    int level = HIGH;
    digitalWrite(PC13, level);

    while (1) {
        digitalWrite(PB0, digitalRead(PA1));
        uint32_t now = millis();
        if (now - last >= 500u) {
            last = now;
            level = !level;
            digitalWrite(PC13, level);
        }
        delay(5);
    }
}
`,
    steps: [
      'Watch the onboard LED blink. PC13 is active LOW, so the LED is lit when its output is zero.',
      'Press the button between blinks. The red LED responds because PA1 is checked about every 5 ms, even while the next blink is still hundreds of milliseconds away.',
      'Change 500u to 1000u. This slows the blink alone. The unsigned subtraction now - last also works across a 32-bit timer wrap for short intervals like these.',
    ],
    challenge:
      'Blink every 100 ms while the button is held and every 500 ms while it is released, keeping the red LED responsive.',
    hint: 'Read PA1 into a variable called pressed. Replace 500u with (pressed ? 100u : 500u).',
    question: 'Why does the button respond between blinks?',
    choices: [
      'PC13 generates a button interrupt',
      'The loop checks PA1 on every pass',
      'millis pauses the processor',
    ],
    answer: 1,
    explanation:
      'Only the PC13 update waits for the elapsed-time condition. Each loop still reads PA1 and drives PB0.',
  },
  {
    id: 'gpio',
    title: 'Write GPIO registers',
    topic: 'Memory-mapped I/O',
    minutes: 12,
    sensor: 'none',
    description:
      'Control PB0 through peripheral registers. The processor uses ordinary memory loads and stores to configure the GPIO hardware.',
    source: String.raw`#include "lab.h"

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
`,
    steps: [
      'Run the program. The red LED repeats the first lesson using direct register writes. APB2ENR enables the peripheral clock required by port B.',
      'GPIOB’s CRL allocates four bits to each pin from 0 to 7. The mask clears only PB0’s bits. The value 2 selects push-pull output mode with a 2 MHz speed setting.',
      'A write of 1 to BSRR bit 0 sets PB0. A write of 1 to bit 16 clears it. BSRR lets the processor update selected pins in a single store.',
    ],
    challenge:
      'Make a double flash. Set PB0 HIGH for 100 ms, LOW for 100 ms, HIGH for 100 ms and LOW for 700 ms.',
    hint: 'Repeat both BSRR writes inside the same loop and adjust the four waits.',
    question: 'Which BSRR bit clears output pin 3 on the same port?',
    choices: ['3', '16', '19'],
    answer: 2,
    explanation:
      'BSRR bits 0–15 set pins and bits 16–31 reset pins. To reset pin 3, write a 1 at position 16 + 3.',
  },
  {
    id: 'systick',
    title: 'Handle a timer interrupt',
    topic: 'SysTick',
    minutes: 12,
    sensor: 'none',
    description:
      'SysTick is a countdown timer inside the Cortex-M3. Its interrupt handler can run even while the main loop waits. Here the handler controls PB0 and the main loop reports a shared counter.',
    source: String.raw`#include "lab.h"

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
`,
    steps: [
      'Run the program. The red LED changes twice per second even though the serial monitor gets just one update per second.',
      'At 8 MHz the timer counts 80,000 cycles in 10 ms. LOAD is one less because the timer counts through zero. VAL clears the current count. CTRL sets the clock source, interrupt and enable bits.',
      'Each interrupt increments ticks. The volatile qualifier makes the main loop read the latest value from memory. Every 50th interrupt, XOR with 1 flips bit zero of the output register.',
    ],
    challenge:
      'Make the LED blink twice per second without changing the interrupt rate or the serial update rate.',
    hint: 'A complete blink needs two toggles. Change the divisor in ticks % 50u to toggle four times per second.',
    question: 'At 100 interrupts per second, how many ticks elapse in 250 ms?',
    choices: ['250', '50', '25'],
    answer: 2,
    explanation: 'A tick takes 10 ms, so 25 ticks take one quarter of a second.',
  },
  {
    id: 'asm',
    title: 'Write a Thumb instruction',
    topic: 'ARM assembly',
    minutes: 12,
    sensor: 'pot',
    description:
      'The Cortex-M3 executes Thumb instructions. Use a logical shift right to keep the top four bits of a 12-bit ADC sample, turning the knob into a 16-position selector.',
    source: String.raw`#include "lab.h"

int main(void) {
    serialBegin(115200);

    while (1) {
        unsigned raw = analogRead(PA0);
        unsigned level;

        __asm__ volatile (
            "lsrs %0, %1, #8"
            : "=r" (level)
            : "r" (raw)
            : "cc"
        );

        serialPrint("Level: ");
        serialPrintInt(level);
        serialPrint("\n");
        delay(250);
    }
}
`,
    steps: [
      'Move the knob across its range. Each group of 256 consecutive ADC codes maps to one level from 0 through 15.',
      'Read LSRS as logical shift right, updating flags. The compiler picks registers for the output %0 and input %1. The #8 operand discards eight low bits.',
      'Set the knob to 50%. Click line number 10 beside __asm__ to set a breakpoint, then run again. Inspect the instruction and registers. Step once to see 2048 (0x800) become 8 in the destination register.',
      'The =r constraint requests a register for the result, r supplies a register input, and cc tells the compiler that condition flags may change. Click line 10 again to remove the breakpoint.',
    ],
    challenge: 'Keep only the top three bits so that full scale reads 7.',
    hint: 'There are 12 input bits. Subtract the three bits to keep and use the remainder as the shift count.',
    question: 'What is the result of logically shifting 2048 right by 8 bits?',
    choices: ['8', '16', '256'],
    answer: 0,
    explanation:
      'Shifting an unsigned integer right by eight divides by 2⁸ and drops any remainder. Here 2048 divided by 256 is 8.',
  },
  {
    id: 'porch',
    title: 'Build a smart porch light',
    topic: 'Capstone',
    minutes: 15,
    sensor: 'light',
    description:
      'Combine a photoresistor and a motion detector. The lamp should light only when it is dark and someone is present. Two different light thresholds prevent flicker near dusk.',
    source: String.raw`#include "lab.h"

int main(void) {
    pinMode(PA2, INPUT);
    pinMode(PB0, OUTPUT);
    serialBegin(115200);
    int dark = 0;

    while (1) {
        int raw = analogRead(PA0);
        int light = (raw * 100 + 2047) / 4095;
        if (light < 35) dark = 1;
        if (light > 45) dark = 0;

        int motion = digitalRead(PA2);
        int on = dark && motion;
        digitalWrite(PB0, on);

        serialPrint(dark ? "Dark" : "Bright");
        serialPrint(motion ? "  Motion" : "  Idle");
        serialPrint(on ? "  ON\n" : "  OFF\n");
        delay(200);
    }
}
`,
    steps: [
      'Keep the photoresistor on PA0. Choose Add sensor and attach the PIR sensor on PA2. Run the program and set the light to 20%.',
      'Turn motion on and off. Check the LED and serial output. The && operator requires both dark and motion to be true.',
      'Leave motion on. Raise the light from 20% to 40%, then 60%. Lower it to 40% again. Notice that the LED behaves differently at the same light level.',
      'This memory effect is called hysteresis. Between 35% and 45% neither assignment runs, so dark retains its previous value. Small fluctuations inside the band cannot switch the LED.',
    ],
    challenge:
      'Add a push button on PA1 that forces the lamp on at any light level, even without motion.',
    hint: 'Configure PA1 as INPUT before the loop. Combine the two conditions as (dark && motion) || digitalRead(PA1).',
    question: 'Motion is active and light changes from 20% to 40%, then to 46%. What does the lamp do?',
    choices: ['On, off, off', 'On, on, off', 'Off, on, on'],
    answer: 1,
    explanation:
      'At 20% the program sets dark. At 40% the value is preserved. At 46% the upper threshold is crossed, so the lamp turns off.',
  },
  ...halLessons,
]
