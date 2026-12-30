// Each jumper endpoint occupies a separate socket. Repeated column numbers
// intentionally join component leads through the breadboard's metal strips.
const wire = (n, from, to, color) => ({
  id: 'W' + n,
  kind: 'wire',
  pins: [from, to],
  color,
})
const resistor = (n, from, to, value) => ({
  id: 'R' + n,
  kind: 'resistor',
  pins: [from, to],
  value,
})
const led = (n, anode, cathode, color) => ({
  id: 'D' + n,
  kind: 'led',
  pins: [anode, cathode],
  color,
})

export const breadExamples = [
  {
    id: 'blink',
    name: 'Blink a red LED',
    description: 'Trace current from PB0 through a resistor and LED to ground.',
    steps: [
      'Follow the blue wire to column 13, then R1 to the LED in column 17.',
      'Count five flashes. Each HIGH and LOW lasts half a second.',
      'Change both delays to 250 ms. How many flashes fit in five seconds?',
    ],
    parts: [
      wire(1, 'GND', 'T-5', 'black'),
      wire(2, 'PB0', 'A13', 'blue'),
      resistor(1, 'C13', 'C17', 330),
      led(1, 'E17', 'E19', 'red'),
      wire(3, 'A19', 'T-19', 'black'),
    ],
    source: String.raw`#include "lab.h"

int main(void) {
    serialBegin(115200);
    pinMode(PB0, OUTPUT);

    while (1) {
        digitalWrite(PB0, HIGH);
        serialPrint("LED on\n");
        delay(500);

        digitalWrite(PB0, LOW);
        serialPrint("LED off\n");
        delay(500);
    }
}
`,
  },
  {
    id: 'button',
    name: 'Stop or go',
    description: 'Read a push button on PA1 and switch between two LEDs.',
    steps: [
      'With the button released, R3 holds PA1 low. Find the red light.',
      'Hold the button down. PA1 goes high and the green light takes over.',
      'Swap PB0 and PB1 in the two digitalWrite calls. Test both states.',
    ],
    parts: [
      wire(1, 'GND', 'T-5', 'black'),
      wire(2, '3V3', 'T+7', 'red'),
      wire(3, 'T-2', 'B-2', 'black'),
      wire(4, 'PB1', 'A9', 'orange'),
      resistor(1, 'C9', 'C5', 330),
      wire(5, 'E5', 'F5', 'orange'),
      led(1, 'H5', 'H7', 'red'),
      wire(6, 'J7', 'B-7', 'black'),
      wire(7, 'PB0', 'A17', 'blue'),
      resistor(2, 'C17', 'C13', 330),
      wire(8, 'E13', 'F13', 'blue'),
      led(2, 'H13', 'H15', 'green'),
      wire(9, 'J15', 'B-15', 'black'),
      wire(10, 'PA1', 'A24', 'green'),
      wire(11, 'T+22', 'A22', 'red'),
      { id: 'SW1', kind: 'button', pins: ['E22', 'E24'], value: 0 },
      resistor(3, 'C24', 'C28', 10000),
      wire(12, 'A28', 'T-28', 'black'),
    ],
    source: String.raw`#include "lab.h"

int main(void) {
    serialBegin(115200);
    pinMode(PA1, INPUT);
    pinMode(PB1, OUTPUT);  // Red
    pinMode(PB0, OUTPUT);  // Green
    int previous = -1;

    while (1) {
        int pressed = digitalRead(PA1);
        digitalWrite(PB1, !pressed);
        digitalWrite(PB0, pressed);

        // Report only changes, including startup.
        if (pressed != previous) {
            serialPrint(pressed ? "GO\n" : "STOP\n");
            previous = pressed;
        }
        delay(50);
    }
}
`,
  },
  {
    id: 'pot',
    name: 'Measure a knob',
    description: 'Compare the PA0 reading with the voltage at a potentiometer wiper.',
    steps: [
      'At 50%, expect about 2048 counts and 1650 millivolts.',
      'Move the knob to both ends. Find the smallest and largest readings.',
      'Predict the voltage at 25%, then compare it with the printed value.',
    ],
    parts: [
      wire(1, 'GND', 'T-5', 'black'),
      wire(2, '3V3', 'T+7', 'red'),
      wire(3, 'T+16', 'A16', 'red'),
      wire(4, 'PA0', 'A18', 'green'),
      wire(5, 'A20', 'T-20', 'black'),
      { id: 'RV1', kind: 'pot', pins: ['D16', 'D18', 'D20'], value: 50 },
    ],
    source: String.raw`#include "lab.h"

int main(void) {
    serialBegin(115200);

    while (1) {
        int raw = analogRead(PA0);
        // Add half the divisor to round.
        int mv = (raw * 3300 + 2047) / 4095;
        serialPrintInt(raw);
        serialPrint(" counts | ");
        serialPrintInt(mv);
        serialPrint(" mV\n");
        delay(250);
    }
}
`,
  },
  {
    id: 'rc',
    name: 'Charge a capacitor',
    description: 'Drive a resistor from PB0 and watch the capacitor voltage on PA0.',
    steps: [
      'Find the joint between R1, the positive lead of C1 and PA0.',
      'Compare the readings after one and five seconds of charging.',
      'Change R1 from 10 kΩ to 20 kΩ. Does the voltage rise faster or slower?',
    ],
    parts: [
      wire(1, 'GND', 'T-5', 'black'),
      wire(2, 'PB0', 'A14', 'blue'),
      wire(3, 'PA0', 'A18', 'green'),
      resistor(1, 'C14', 'C18', 10000),
      { id: 'C1', kind: 'capacitor', pins: ['E18', 'E20'], value: 100 },
      wire(4, 'A20', 'T-20', 'black'),
    ],
    source: String.raw`#include "lab.h"

void measure(void) {
    // 20 samples, a quarter second apart.
    for (int i = 1; i <= 20; i++) {
        delay(250);
        int raw = analogRead(PA0);
        int mv = (raw * 3300 + 2047) / 4095;
        serialPrintInt(i * 250);
        serialPrint(" ms | ");
        serialPrintInt(mv);
        serialPrint(" mV\n");
    }
}

int main(void) {
    serialBegin(115200);
    pinMode(PB0, OUTPUT);

    while (1) {
        digitalWrite(PB0, HIGH);
        serialPrint("Charging\n");
        measure();

        digitalWrite(PB0, LOW);
        serialPrint("Discharging\n");
        measure();
    }
}
`,
  },
  {
    id: 'light',
    name: 'Dusk lamp',
    description: 'Use a light sensor and two thresholds to prevent flicker.',
    steps: [
      'Set light to 20%. The divider gives a low reading and the lamp turns on.',
      'Move to 50%. Then try 80% to turn the lamp off.',
      'Return to 50%. Why does the same reading now leave the lamp off?',
    ],
    parts: [
      wire(1, 'GND', 'T-5', 'black'),
      wire(2, '3V3', 'T+7', 'red'),
      wire(3, 'PB0', 'A12', 'blue'),
      resistor(1, 'C12', 'C8', 330),
      led(1, 'E8', 'E6', 'yellow'),
      wire(4, 'A6', 'T-6', 'black'),
      wire(5, 'T+18', 'A18', 'red'),
      wire(6, 'PA0', 'A20', 'green'),
      { id: 'LDR1', kind: 'ldr', pins: ['E18', 'E20'], value: 20 },
      resistor(2, 'C20', 'C24', 10000),
      wire(7, 'A24', 'T-24', 'black'),
    ],
    source: String.raw`#include "lab.h"

int main(void) {
    serialBegin(115200);
    pinMode(PB0, OUTPUT);
    int lamp = LOW;

    while (1) {
        int light = analogRead(PA0);
        if (light < 1800) {
            lamp = HIGH;
        } else if (light > 2300) {
            lamp = LOW;
        }
        // In between, keep the previous state.
        digitalWrite(PB0, lamp);
        serialPrintInt(light);
        serialPrint(lamp ? " | ON\n" : " | OFF\n");
        delay(250);
    }
}
`,
  },
]
