# C from the beginning

You can start with the simulator alone. In PinLab, open **Lessons → C basics → Hello, STM32!**. You will write a short message, learn to predict what each instruction does and eventually control an LED from a sensor.

## Your first five minutes

1. Open **Learn** and find `main.c`. This file holds your C source code, the instructions you can read and edit. Select an explanation under **Read the code** to locate the matching line.
2. Choose **Run code**. PinLab translates the source into instructions for the simulated ARM processor. Look in **Serial monitor**, the text window where the board sends messages. You should see `Hello, STM32!`.
3. Choose **Practice**. In the quoted message, change only `STM32` to `C`. Select **Check my code**. A successful check means the program finished and printed the target text.
4. Choose **Quiz** and answer the question. The lesson is complete once both the coding challenge and the quiz pass.

Here is the complete first program.

```c
#include "lab.h"

int main(void) {
    serialBegin(115200);
    serialPrint("Hello, STM32!\n");
    return 0;
}
```

Read it from `main`. A function is a named group of instructions. The braces `{` and `}` surround the ones in this function. The `int` at the beginning says `main` returns a whole number. The `void` inside the parentheses means this version takes no inputs.

Writing a function name followed by parentheses **calls** that function. The value inside the parentheses is information you give it. Here `serialBegin` sets up the connection and `serialPrint` sends a message. The first line, `#include "lab.h"`, tells the compiler where to find declarations for those functions.

Double quotes mark the text. Inside the quotes, `\n` represents a newline. A semicolon ends each of these statements. Finally, `return 0;` ends the program successfully. **Finished** is the expected result in these exercises.

## How to practice

Before every run, predict the exact output. Change one thing, run again and explain any difference. If you get stuck, **Show hint** gives a clue. **Compare with a solution** shows a working program while keeping your own edits in place.

The checker compares the text, including spaces, capitals and line breaks. It uses the starting sensor settings. A matching message is one test case. To check your reasoning, try another input and see whether the program still behaves correctly.

Use **Debug** for a separate exercise with one deliberate mistake. Run the program, compare its output with the target, repair the code and select **Check fix**. Return to **Practice** to find your original work. The two versions are saved separately in your browser.

To review a topic later, open **Lessons → C basics**. Search for a concept or a piece of code such as `serialWrite`. **Flashcards** lets you answer from memory before revealing the explanation. Choose **Review again** to put a card at the end of the deck.

| Lessons | You will learn to | Try this before moving on |
| --- | --- | --- |
| 1–2 | Print text and control line breaks | Make two calls print on one line. |
| 3–6 | Store numbers, update them and calculate results | Convert 125 seconds into minutes and leftover seconds. |
| 7–8 | Choose what happens with `if` and `else` | Test a temperature just below, exactly at and just above a limit. |
| 9–10 | Repeat work with `while` and `for` | Count the number of passes without running the loop. |
| 11–13 | Write functions and work with arrays and strings | Identify the last valid index of a four-item array. |
| 14–15 | Group values and pass their addresses | Draw which variable a pointer refers to. |
| 16–17 | Choose integer sizes and combine individual bits | Predict what happens when an eight-bit unsigned counter passes 255. |
| 18–20 | Measure voltage, drive PB0 and pass pin settings | Explain why the LED changes state at the halfway point. |
| 21–22 | Remember a reading and control diagnostic output | Predict what survives a function call, a reset or a new build. |
| 23–24 | Model device states and test a threshold | Draw the sensor cycle and find a bug that appears at just one voltage. |
| 25–26 | Buffer bytes and inspect a compiled function call | Trace a byte through a queue and a number through an ARM register. |

## Work through a loop on paper

In **Add a sequence of numbers**, the counter `n` changes on each pass. The variable `total` keeps the sum so far. The **Starter walkthrough** in this lesson illustrates the original program. Use **Next** to compare its steps with your predictions, then run your own code to see how your edits change the total.

```c
int total = 0;
for (int n = 1; n <= 4; n = n + 1) {
    total = total + n;
}
```

For `total = total + n`, calculate the right side before replacing the value on the left. The same name can appear on both sides of an assignment.

| Counter `n` | Total before | Total after |
| --- | --- | --- |
| 1 | 0 | 1 |
| 2 | 1 | 3 |
| 3 | 3 | 6 |
| 4 | 6 | 10 |

The update makes `n` equal to 5. The test `5 <= 4` fails and execution continues after the loop. To see the intermediate results on the board, put these lines **inside** the loop just after the addition.

```c
serialPrintInt(total);
serialPrint("\n");
```

Keep the original final print for one run. You should see 10 twice. Explain which print produced each copy, then remove the extra lines before checking your exercise.

## Fix a mistake on purpose

In **Hello, STM32!**, remove the semicolon after `serialPrint` and run again. Read the first compiler error and its line number. Put the semicolon back, then run again. You just practiced debugging a syntax error, a problem with the way an instruction is written.

| Symptom | First thing to check |
| --- | --- |
| The compiler expected a semicolon | Inspect the highlighted line and the statement above it. |
| A name is undeclared | Check spelling and capital letters. Declare a variable before using it. |
| A number prints as a word | `serialPrint("count")` sends five letters. `serialPrintInt(count)` sends the value of an integer variable named `count`. |
| The program keeps running | Pause it. Check whether each loop changes the value used in its stopping condition. |
| The output looks right but the check fails | Compare the first differing line. Check spaces, punctuation and the final `\n`. |
| Moving the sensor changes nothing | Choose **Circuit**, adjust the input, then run again. These examples read the sensor once. |

## Keep a reading between calls

In **Remember the last reading**, the board receives temperatures of 20, 23 and 21 degrees. Cover the sample output and trace the subtraction for each call. The first reading uses a baseline of zero.

| New reading | Previous in the starter | Change printed | Previous with `static` | Change printed |
| --- | --- | --- | --- | --- |
| 20 | 0 | 20 | 0 | 20 |
| 23 | 0 | 23 | 20 | 3 |
| 21 | 0 | 21 | 23 | −2 |

Add a fourth call with the same temperature. A change of zero is a good test of your fix. Run it twice and check the first line each time. The stored reading survives a return from `report`, but a fresh run starts again at zero. The name `previous` stays local to `report` throughout.

## Follow a byte through a queue

In **Buffer bytes for the UART**, four slots can hold three waiting bytes. One stays spare so equal read and write indexes always mean empty. The letters in this table are the ones still waiting to go to the serial port.

| Action | Next read | Next write | Waiting in send order | Already sent |
| --- | --- | --- | --- | --- |
| Add P, O and W | 0 | 3 | POW | — |
| Send one | 1 | 3 | OW | P |
| Add E | 1 | 0 | OWE | P |
| Try to add R | 1 | 0 | OWE | P |

Why does the last row look unchanged? A write into slot 0 would move the write index to 1, equal to the read index. The queue refuses R. Trace what happens if you send O just before that attempt. Now slot 0 can hold R, even though W and E at higher indexes will go out first.

The example calls both helpers from one function. A real UART driver might also access the queue in an interrupt. That design needs a separate review of which code may update each index and when.

## Inspect an ARM function call

Open **Trace a C call on ARM** with its original source. On a phone, choose **Code & monitor**. Click line number 9 beside `corrected(42, 7)` and choose **Run**. When the status reads **Breakpoint**, inspect **Registers**. Choose **HEX** to display the register values in decimal.

The instruction at the top is the one the processor will execute next. **Step** executes one Thumb instruction. Several steps can refer to the same line of C.

| Next instruction | What to check | After one step |
| --- | --- | --- |
| `bl` followed by an address | R0 holds 42 and R1 holds 7 | Execution enters `corrected`. LR records the way back. |
| `str` and `ldr` | These save and reload values in memory | Keep stepping until you see `subs`. |
| `subs r0, r0, r1` | Predict 42 minus 7 | R0 becomes 35. |
| `bx lr` | R0 still holds 35 | Execution returns to line 9 in `main`. |

Remove the breakpoint, choose **Resume** and check **Serial monitor**. Now repeat with the challenge inputs. Can you predict the result before the call to `serialPrintInt`?

This trace uses PinLab’s debug build for the Cortex-M3. An optimizing compiler could replace the call with a constant. The same C source can therefore lead to different machine instructions.

## From C to an STM32 board

In **Drive the red LED**, try 49% and 50% light. The sensor on PA0 converts light into a voltage. The analog-to-digital converter turns that voltage into a number. The C program compares the number with 2048 and writes a level to PB0. The output and the message should agree.

Lesson 20, **Pass a pin configuration**, passes a structure to a function by address. When you open **Blink with STM32 HAL**, look for the same pattern in `HAL_GPIO_Init(GPIOB, &led)`. The HAL is ST’s hardware abstraction layer, a collection of functions for working with the chip.

The C basics exercises use PinLab’s `lab.h` helpers. Keep those programs in the simulator. Follow [the board learning guide](LEARNING.md) for continuously running examples and [the HAL project guide](engine/hal/README.md) for working with physical hardware.

## Further reading

The chapter links, flashcards and topics in lessons 21–26 draw on [C, byte by byte](https://umid0vic.github.io/c-lang/) by umid0vic. The course uses concepts from the 41-chapter edition supplied as `redesigned.zip` and the expanded 69-chapter web edition. The chapter numbers follow the web edition. The programs, challenges and Cortex-M3 walkthrough here were written for PinLab. The exercises run without the reference site. Only the optional reading links need internet access. The reference covers several language versions and processor families. This kit compiles the examples as GNU C11 for ARM.

| PinLab lessons | Related chapters in C, byte by byte |
| --- | --- |
| 21–22 | [Scope](https://umid0vic.github.io/c-lang/scope.html), [Qualifiers and storage classes](https://umid0vic.github.io/c-lang/types-iv-qualifiers-and-specifiers.html), [The C preprocessor](https://umid0vic.github.io/c-lang/the-c-preprocessor.html) |
| 23–24 | [Enums](https://umid0vic.github.io/c-lang/enumerated-types-enum.html), [Unit tests and boundaries](https://umid0vic.github.io/c-lang/unit-tests.html) |
| 25 | [Stacks and circular queues](https://umid0vic.github.io/c-lang/queues.html) |
| 26 | [CPU registers and instructions](https://umid0vic.github.io/c-lang/cpu-registers.html), [Read compiler assembly](https://umid0vic.github.io/c-lang/assembly.html), [Calling conventions and stack frames](https://umid0vic.github.io/c-lang/calling-conventions.html) |
