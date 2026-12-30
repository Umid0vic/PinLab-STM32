# Learn circuits with the STM32 breadboard

Open **My breadboard** from the project menu to build from scratch. To keep your current C program, choose **Breadboard** on the sensor canvas instead. Each project remembers its own circuit in this browser. The **Sensors** arrow switches back to the separate sensor setup. Only the visible setup drives the simulated inputs.

## Your first circuit, without code

The Blue Pill’s supply pins work before you press Run. Try making a red LED glow on an empty board.

1. Drag **Resistor** from the tray to **C7**. Its other lead should land on **C11**. Leave the value at 330 Ω.
2. Select **Back to parts** (×), pick **LED**, then tap **E11**. Look for **A** at E11 and **K** at E13. If they are reversed, use **Swap leads**.
3. Close the part controls. Tap the **3V3** pin on the Blue Pill, then **A7**. A red jumper joins the two.
4. Tap **GND**, then **A13**. The second jumper closes the circuit. The LED should light.
5. Select the resistor. Read the current, then change its value to 1 kΩ. Watch the LED dim. Explain why using the voltage drop across the resistor and Ohm’s law, *I = V / R*.
6. Choose **Probe** and tap **B11**, then **B13**. The difference is the voltage across the LED. Try moving the ground jumper to a different column. What happens to the LED?

## Workbench controls

- **Place a part** by dropping it onto a hole or selecting it and tapping a hole. To choose the exact span, select a part type and drag between two holes on the same row or column. A potentiometer needs room for a third contact halfway between the endpoints.
- **Edit a part** by selecting it. Change its value or color, rotate it, swap leads, duplicate it or delete it. Drag the body to move it. To change one connection, select the part or wire, then drag an orange endpoint to a free hole. Use a vacant hole on the same clip to branch.
- **Try the controls** by holding a push button or tapping a switch. Select a knob or photoresistor to adjust its position or light level. Click a warning to see which connections to check.
- **Navigate** by dragging empty space to pan and using the zoom buttons or mouse wheel. Fit circuit restores the full view. Press Escape to cancel, R to rotate a selected part or Delete to remove it. In **Circuit tools** (…), use **Place by socket** to type exact endpoints.
- **Save your work** with **Circuit tools → Save circuit file**. A circuit JSON file contains connections, component values and colors. Save the C source separately from the editor. The kit includes a `main.c` and `circuit.json` pair under `examples/breadboard/` for each example. Undo restores a layout after clearing the board or opening another file.

Choose **Examples** to try five wired circuits with C programs. Choose the **?** button for an experiment and a way to restore its wiring. Trace the current path before reading the program. Make one change at a time and predict what you should see.

## Which holes are connected?

A breadboard has metal clips under the holes. All the holes joined by one clip form a **node**. They share a voltage. In this kit each numbered column contains two separate clips.

| Holes | Connection |
| --- | --- |
| A13, B13, C13, D13, E13 | One clip above the center gap |
| F13, G13, H13, I13, J13 | A second clip below the gap |
| T+1 through T+30 | One continuous top positive rail |
| T-1 through T-30 | A separate top negative rail |
| B+1 through B+30 and B-1 through B-30 | Two more independent rails at the bottom |

The plus and minus markings are labels. A jumper to **3V3** supplies 3.3 volts. A jumper to **GND** establishes the zero-volt reference. A wire that crosses another wire makes no connection at the crossing. Use a vacant hole on the same clip to join another lead.

Try a prediction. If the STM32 drives A13 high, which of E13, F13 and A14 will also be high on an otherwise empty breadboard? Only E13 shares the clip. Put a jumper between E13 and F13 and now J13 is on the same node too.

## 1. Blink a red LED

A GPIO is a general-purpose input or output pin. In this example the program sets PB0 to output mode. Writing HIGH supplies a voltage close to 3.3 V. Writing LOW brings it close to ground.

Follow the loop through the actual sockets.

```text
PB0 ─── A13
         │
        C13 ─── R1 (330 Ω) ─── C17
                                │
                               E17 ─── D1 (A → K) ─── E19
                                                       │
                                                      A19 ─── T-19
                                                               │
                                                              T-5 ─── GND
```

Holes with the same column number in the upper bank share a clip. The two T- holes share a rail. The LED conducts from its anode **A** to its cathode **K**. The resistor limits current. If a red LED drops about 2 V, a quick estimate for the current is (3.3 − 2) / 330 ≈ 0.004 A, or 4 mA. The simulated output pin also has some resistance.

**Experiment.** The two 500 ms delays make a one-second cycle. Change the first delay to 200 ms and the second to 800 ms. The number of flashes per second stays the same, but the LED spends only one fifth of the time on. Restore equal timing, then compare 330 Ω with 1 kΩ. The larger resistance reduces the current.

## 2. Stop or go

The button SW1 connects 3.3 V to PA1 when pressed. When released, the 10 kΩ resistor R3 provides a path to ground. This **pull-down** gives the open switch a predictable LOW level. A disconnected input without such a path can float.

| Button | PA1 | Red D1 on PB1 | Green D2 on PB0 | Message |
| --- | --- | --- | --- | --- |
| Released | LOW | On | Off | STOP |
| Held | HIGH | Off | On | GO |

In C, `!pressed` turns zero into one and any nonzero value into zero. That lets the two outputs take opposite states. The expression `pressed ? "GO" : "STOP"` chooses the first string when the condition is true, otherwise the second. The program remembers the previous input and reports changes only.

**Experiment.** Trace the orange and blue jumpers across the center gap. Then find the black jumper between T-2 and B-2. Predict which lights will lose their return path if you remove it. Both LEDs use the bottom rail. The button and pull-down still use the top rails, so the program can keep reporting changes.

## 3. Measure a knob

A potentiometer is a resistor with a movable contact called a **wiper**. RV1 has 3.3 V on its A end at D16 and ground on B at D20. Its wiper at D18 shares a clip with A18, which leads to PA0. The knob divides the supply voltage.

The analog-to-digital converter (ADC) assigns one of 4096 codes to a voltage between 0 and 3.3 V. The largest code is 4095 because counting starts at zero.

| Knob | Wiper voltage | Approximate ADC code |
| --- | --- | --- |
| 0% | 0 V | 0 |
| 25% | 0.825 V | 1024 |
| 50% | 1.65 V | 2048 |
| 75% | 2.475 V | 3071 |
| 100% | 3.3 V | 4095 |

**Experiment.** Predict what happens at 25% if you swap the two outer connections and leave the wiper in place. The wiper should now be near 2.475 V. In the program, `(raw * 3300 + 2047) / 4095` converts counts to millivolts. Multiplication comes first to preserve the fraction. Adding half the divisor rounds the result to the nearest millivolt.

## 4. Charge a capacitor

PB0 drives a 10 kΩ resistor R1. At column 18, the resistor meets PA0 and the positive lead of C1. The capacitor’s negative lead goes to ground. When PB0 goes HIGH, charge enters C1 through R1. When PB0 goes LOW, C1 discharges through the same resistor.

The **time constant** tells you how quickly the voltage changes. Multiply resistance in ohms by capacitance in farads. Here 100 µF is 0.0001 F, so 10,000 × 0.0001 = 1 second.

| Time after changing PB0 | Charging from 0 V | Discharging from 3.3 V |
| --- | --- | --- |
| 1 second | 2.09 V | 1.21 V |
| 2 seconds | 2.85 V | 0.45 V |
| 5 seconds | 3.28 V | 0.02 V |

These are ideal estimates. The simulator samples in time steps, and the next phase begins before the voltage reaches the exact endpoint. Expect small differences. The timestamps restart at the beginning of each five-second phase.

**Experiment.** Double R1 to 20 kΩ. After one second the capacitor should have charged less than before. After two seconds it should be close to the old one-second voltage. Explain why changing the resistance alters the speed even though PB0 still switches between the same two levels.

## 5. Dusk lamp

A photoresistor, also called an LDR, has less resistance in brighter light. LDR1 connects 3.3 V to the measurement node at column 20. R2 connects that node to ground. PA0 reads the voltage between them.

At 50% light the modeled LDR and R2 are both 10 kΩ. Two equal resistances divide 3.3 V in half, giving about 2048 counts. Try these settings **in order**.

| Light | Approximate ADC code | Lamp |
| --- | --- | --- |
| 20% | 822 | On |
| 50% | 2048 | Stays on |
| 80% | 3273 | Off |
| 50% | 2048 | Stays off |

The lamp switches on below 1800 and off above 2300. Between those limits, including the endpoints, neither branch changes the stored lamp state. This is **hysteresis**. It prevents flicker when readings vary a little near a threshold.

**Experiment.** Replace the two conditions with a single cutoff at 2048. Alternate between 49% and 51% light and compare the number of lamp changes. Restore the original code and repeat.

## What the simulator measures

Up to 100 parts and jumpers can share the 420 sockets. A circuit solver estimates voltages and currents. It accounts for connected strips, internal pull resistors, the load on GPIO outputs, diode polarity and capacitor charge. A 10 kΩ potentiometer models a voltage divider. The photoresistor ranges from about 100 kΩ in darkness to 1 kΩ in bright light. A floating connection has no fixed reference voltage.

The firmware and circuit exchange samples while running. The ADC can measure PA0–PA7 and PB0–PB1. The plotter shows sampled ADC readings and the first LED. Pausing freezes capacitor time. Use **Circuit tools → Discharge capacitors** to start a charging test from zero. The model uses average PWM voltage and can miss brief pulses or rapid transients. Jumper current readings in parallel paths depend on the chosen path through the ideal wires.

## Before trying real parts

These programs use the simulator’s `lab.h` helpers. A physical build needs board-specific firmware. Disconnect power before changing leads. Check the real breadboard for split rails, verify the capacitor’s polarity and voltage rating, keep each LED’s series resistor, and keep analog inputs within the board’s 0–3.3 V range. The simulator uses simplified models and cannot establish that a physical circuit is safe.
