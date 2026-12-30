// Each exercise has a single faulty statement or omission. Keep both versions
// executable so the learner can compare what the same board actually prints.
const c = String.raw

function lab({ before = '', body, fix, ...guide }) {
  const source = [
    '#include "lab.h"',
    '',
    ...(before ? [before, ''] : []),
    'int main(void) {',
    '    serialBegin(115200);',
    body,
    '    return 0;',
    '}',
    '',
  ].join('\n')
  const [bug, repair] = fix
  if (source.split(bug).length !== 2) throw new Error('Expected one debug edit for ' + bug)
  return { ...guide, source, solution: source.replace(bug, repair) }
}

export const debugLabs = {
  'c-hello': lab({
    prompt:
      'The display should put quotation marks around Start. Run the program to see what happened to them.',
    body: c`    serialPrint("Tap ""Start"" to begin\n");`,
    fix: [c`"Tap ""Start"" to begin\n"`, c`"Tap \"Start\" to begin\n"`],
    goal: 'Tap "Start" to begin\n',
    hint: c`Inside a C string, \" sends one quotation mark to the monitor.`,
    explanation:
      'C joins neighboring strings. The original quotes divided the text into three strings, so none reached the monitor. Escaping the two inner quotes keeps them in the message.',
  }),

  'c-lines': lab({
    prompt:
      'The boot log jumps from step 1 to step 3. Restore the missing line without typing a new message.',
    body: c`    serialPrint("1 Load\n");
    // serialPrint("2 Check\n");
    serialPrint("3 Run\n");`,
    fix: ['// serialPrint', 'serialPrint'],
    goal: '1 Load\n2 Check\n3 Run\n',
    hint: 'Look at the two characters before the middle call. What does the compiler do with the rest of that line?',
    explanation:
      'Two slashes start a comment. Removing them makes the second call run between Load and Run.',
  }),

  'c-variable': lab({
    prompt:
      'A and B are neighboring channels. Fix the report so A shows the first channel and B shows the next one.',
    body: c`    int first = 3;
    int next = first + 1;
    serialPrint("A ");
    serialPrintInt(next);
    serialPrint(" B ");
    serialPrintInt(next);
    serialPrint("\n");`,
    fix: [
      c`serialPrint("A ");
    serialPrintInt(next);`,
      c`serialPrint("A ");
    serialPrintInt(first);`,
    ],
    goal: 'A 3 B 4\n',
    hint: 'Trace the name inside each serialPrintInt call. Both numbers are already stored.',
    explanation:
      'The first print read next, which holds 4. Reading first for channel A keeps both labels matched to their values even if the channel numbers change.',
  }),

  'c-assignment': lab({
    prompt:
      'Eight packets are waiting. Two more arrive. Fix the update so the queue keeps the original eight.',
    body: c`    int queued = 8;
    queued = +2;
    serialPrintInt(queued);
    serialPrint(" packets\n");`,
    fix: ['queued = +2', 'queued += 2'],
    goal: '10 packets\n',
    hint: 'The order of the plus and equals signs matters. Put the operation before the equals sign to update a variable.',
    explanation:
      'The expression +2 is simply positive two. Assigning it replaces the old count. The update queued += 2 adds two to the existing count.',
  }),

  'c-math': lab({
    prompt:
      'Each pulse lasts 4 ms followed by a 6 ms pause. Find the duration of three complete cycles, including the final pause.',
    body: c`    int pulse = 4;
    int pause = 6;
    int cycles = 3;
    int duration = pulse + pause * cycles;
    serialPrintInt(duration);
    serialPrint(" ms\n");`,
    fix: ['pulse + pause * cycles', '(pulse + pause) * cycles'],
    goal: '30 ms\n',
    hint: 'Which part of the expression is repeated three times? Group everything that belongs to one cycle.',
    explanation:
      'Multiplication runs before addition. The first calculation counted only one pulse. Parentheses make each cycle last 10 ms and repeat the entire cycle three times.',
  }),

  'c-division': lab({
    prompt:
      'A buffer has seven of eight slots filled. Show the whole percentage, rounding down. Keep the arithmetic in integers.',
    body: c`    int used = 7;
    int slots = 8;
    int percent = used / slots * 100;
    serialPrintInt(percent);
    serialPrint("%\n");`,
    fix: ['used / slots * 100', 'used * 100 / slots'],
    goal: '87%\n',
    hint: 'Work out the integer result of 7 / 8 before looking at the multiplication. Can the division wait?',
    explanation:
      'Integer division discards the fraction in 7 / 8, leaving zero. Multiplying first gives 700 / 8, whose whole part is 87.',
  }),

  'c-if': lab({
    prompt:
      'The latch opens only when the received code matches exactly. A larger code slipped through. Fix the comparison.',
    body: c`    int stored = 347;
    int received = 348;
    if (received >= stored) {
        serialPrint("Open\n");
    } else {
        serialPrint("Locked\n");
    }`,
    fix: ['received >= stored', 'received == stored'],
    goal: 'Locked\n',
    hint: 'Choose a comparison that accepts one value. After fixing it, try 346, 347 and 348.',
    explanation:
      'The operator >= accepts every number from 347 upward. The equality operator == accepts 347 alone.',
  }),

  'c-logic': lab({
    prompt:
      'A motor may start from either control, but only when armed. The remote currently starts a disarmed motor.',
    body: c`    int remote = 1;
    int local = 0;
    int armed = 0;
    if (remote || (local && armed)) {
        serialPrint("Start\n");
    } else {
        serialPrint("Idle\n");
    }`,
    fix: ['remote || (local && armed)', '(remote || local) && armed'],
    goal: 'Idle\n',
    hint: 'First group the two ways to request a start. Then require permission for the entire group.',
    explanation:
      'A true remote request originally made the whole condition true on its own. The repaired condition checks armed for either request.',
  }),

  'c-while': lab({
    prompt:
      'Pack 12 bytes into frames of four bytes each. A full frame is getting left behind. Fix the loop condition.',
    body: c`    int bytes = 12;
    int width = 4;
    int frames = 0;
    while (bytes > width) {
        bytes = bytes - width;
        frames = frames + 1;
    }
    serialPrintInt(frames);
    serialPrint(" frames\n");`,
    fix: ['bytes > width', 'bytes >= width'],
    goal: '3 frames\n',
    hint: 'Trace the remaining bytes through 12, 8 and 4. Should the loop run when exactly four remain?',
    explanation:
      'The strict comparison stopped at four remaining bytes. Allowing equality packs the third frame and leaves zero bytes.',
  }),

  'c-for': lab({
    prompt:
      'Four independent switches each double the number of possible settings. The loop runs four times, yet the result stays zero.',
    body: c`    int settings = 0;
    for (int i = 0; i < 4; i = i + 1) {
        settings = settings * 2;
    }
    serialPrintInt(settings);
    serialPrint(" settings\n");`,
    fix: ['int settings = 0', 'int settings = 1'],
    goal: '16 settings\n',
    hint: 'What starting value can you double four times to get 16? Think about the first multiplication.',
    explanation:
      'Zero times two stays zero. Start a running product at one. The four passes then produce 2, 4, 8 and 16.',
  }),

  'c-function': lab({
    prompt:
      'This reading is eight counts above the baseline. Fix the function call so the sign agrees with the measurement.',
    before: c`int offset(int sample, int baseline) {
    return sample - baseline;
}`,
    body: c`    int zero = 100;
    int raw = 108;
    int delta = offset(zero, raw);
    serialPrintInt(delta);
    serialPrint(" counts\n");`,
    fix: ['offset(zero, raw)', 'offset(raw, zero)'],
    goal: '8 counts\n',
    hint: 'Pair each argument with its parameter by position. Which measurement should become sample?',
    explanation:
      'C passes arguments in order. With raw first, sample receives 108 and baseline receives 100. Both arguments are integers, so the compiler accepts either order.',
  }),

  'c-array': lab({
    prompt:
      'The logger counts bytes as readings. Compute the number of elements from the array itself so the count still works after you add a reading.',
    body: c`    int samples[] = {17, 26, 31};
    int count = sizeof samples;
    serialPrintInt(count);
    serialPrint(" readings\n");`,
    fix: ['sizeof samples;', 'sizeof samples / sizeof samples[0];'],
    goal: '3 readings\n',
    hint: 'sizeof measures bytes. Divide the size of the whole array by the size of one element.',
    explanation:
      'Each int here occupies four bytes. Dividing 12 by 4 counts three elements. Do this where samples is an array. A function parameter declared as an array is actually a pointer.',
  }),

  'c-string': lab({
    prompt:
      'Remove just the question mark from the command. The device currently loses the last letter too.',
    body: c`    char command[] = "RESET?";
    command[4] = '\0';
    serialPrint(command);
    serialPrint("\n");`,
    fix: ['command[4]', 'command[5]'],
    goal: 'RESET\n',
    hint: c`The first R is at index 0. Put the string terminator '\0' exactly where the question mark sits.`,
    explanation:
      'serialPrint stops at the first zero byte. Index 4 holds T, so ending the string there prints RESE. Index 5 replaces only the question mark.',
  }),

  'c-struct': lab({
    prompt:
      'Print both fields from the saved reading. A later update to the live reading is leaking into the report.',
    before: c`struct Sample {
    int channel;
    int value;
};`,
    body: c`    struct Sample live = {2, 12};
    struct Sample saved = live;
    live.value = 19;

    serialPrint("CH");
    serialPrintInt(saved.channel);
    serialPrint(" = ");
    serialPrintInt(live.value);
    serialPrint("\n");`,
    fix: ['serialPrintInt(live.value)', 'serialPrintInt(saved.value)'],
    goal: 'CH2 = 12\n',
    hint: 'Find the name to the left of the dot on each print line. Both fields should come from the same structure.',
    explanation:
      'Assigning live to saved copies both integers. Updating live.value leaves saved.value at 12. The report now reads both fields from that earlier copy.',
  }),

  'c-pointer': lab({
    prompt:
      'The calibration function prints the corrected value, but main still sees the old one. Add one statement that saves the correction through the pointer.',
    before: c`void trim(int *sample) {
    int corrected = *sample - 3;
    serialPrintInt(corrected);
    serialPrint("\n");
}`,
    body: c`    int raw = 50;
    trim(&raw);
    serialPrintInt(raw);
    serialPrint("\n");`,
    fix: ['    serialPrintInt(corrected);', '    *sample = corrected;\n    serialPrintInt(corrected);'],
    goal: '47\n47\n',
    hint: 'Use *sample on the left of an assignment inside trim. The new value already lives in corrected.',
    explanation:
      'C copies the address into sample. Both sample and &raw point to the same integer. Computing a local result leaves raw unchanged until *sample = corrected writes to that address.',
  }),

  'c-width': lab({
    prompt:
      'The counter fell from nine to four. Keep both readings as unsigned bytes, but choose a type for the change that can show a decrease.',
    body: c`    uint8_t previous = 9;
    uint8_t current = 4;
    uint8_t change = current - previous;
    serialPrintInt(change);
    serialPrint(" steps\n");`,
    fix: ['uint8_t change', 'int16_t change'],
    goal: '-5 steps\n',
    hint: 'A difference between two byte readings can range from −255 to 255. Look for a signed type wide enough for both ends.',
    explanation:
      'The subtraction produces −5 as an int. Storing that value in an unsigned byte wraps it to 251. A signed 16-bit integer preserves the negative result.',
  }),

  'c-bits': lab({
    prompt:
      'Clear only bit 2 of the switch register. Bits 3 and 0 should stay on. Keep the operation useful for other starting patterns.',
    body: c`    unsigned switches = 13u;
    unsigned mask = 1u << 2;
    switches = switches & mask;
    serialPrintInt(switches);
    serialPrint("\n");`,
    fix: ['switches & mask', 'switches & ~mask'],
    goal: '9\n',
    hint: 'The & operator keeps bits where the mask contains ones. Use ~ to flip all the mask bits first.',
    explanation:
      'In the low four bits, 13 is 1101 and the mask is 0100. Inverting the mask gives 1011 in those positions. Applying & leaves 1001, which equals 9.',
  }),

  'c-sensor': lab({
    prompt:
      'The ten-bar gauge reads empty with the knob at 50%. Match the ADC input to the wiring. Keep the scale calculation.',
    body: c`    int raw = analogRead(PA3);
    int bars = raw * 10 / 4095;
    serialPrintInt(bars);
    serialPrint(" bars\n");`,
    fix: ['analogRead(PA3)', 'analogRead(PA0)'],
    goal: '5 bars\n',
    hint: 'Inspect the potentiometer signal wire. The two analog input pins can have completely different voltages.',
    explanation:
      'The knob feeds PA0. The unused PA3 input reads zero in this kit. With PA0 at its midpoint, 2048 × 10 divided by 4095 gives five whole bars.',
  }),

  'c-led': lab({
    prompt:
      'At 32% light the red lamp should glow. The program requests HIGH but PB0 reads LOW. Repair the pin setup and check the LED.',
    body: c`    pinMode(PB0, INPUT);
    int light = analogRead(PA0);
    digitalWrite(PB0, light < 2048);
    serialPrint("PB0 = ");
    serialPrintInt(digitalRead(PB0));
    serialPrint("\n");`,
    fix: ['pinMode(PB0, INPUT)', 'pinMode(PB0, OUTPUT)'],
    goal: 'PB0 = 1\n',
    hint: 'A pin that drives an LED needs a different mode from a pin that senses a button.',
    explanation:
      'Writing the output register changes the stored bit. PB0 must be in output mode to drive that level onto the pin. At 32% light, the comparison produces 1 and the LED lights.',
  }),

  'c-bridge': lab({
    prompt:
      'Both LEDs should light. The external LED needs a high level and the onboard LED needs a low level. Make the helper respect each configuration.',
    before: c`struct Lamp {
    unsigned pin;
    unsigned on_level;
};

void turn_on(struct Lamp *lamp) {
    pinMode(lamp->pin, OUTPUT);
    digitalWrite(lamp->pin, HIGH);
}`,
    body: c`    struct Lamp red = {PB0, HIGH};
    struct Lamp green = {PC13, LOW};
    turn_on(&red);
    turn_on(&green);

    serialPrint("PB0 ");
    serialPrintInt(digitalRead(PB0));
    serialPrint("\nPC13 ");
    serialPrintInt(digitalRead(PC13));
    serialPrint("\n");`,
    fix: ['digitalWrite(lamp->pin, HIGH)', 'digitalWrite(lamp->pin, lamp->on_level)'],
    goal: 'PB0 1\nPC13 0\n',
    hint: 'Read the second field through the same pointer used for the pin number.',
    explanation:
      'The constant HIGH ignored the second field. Reading lamp->on_level lets one helper drive both circuits. PC13 sinks current when low, so a zero lights the onboard LED.',
  }),
  'c-scope': lab({
    before: c`static int samples = 0;

void record(void) {
    int samples = 0;
    samples = samples + 1;
}`,
    body: c`    record();
    record();
    record();
    serialPrintInt(samples);
    serialPrint("\n");`,
    fix: ['    int samples = 0;\n', ''],
    goal: '3\n',
    prompt:
      'Three calls should count three samples. The display stays at zero. Find the second variable with the same name.',
    hint: 'Look inside record. Remove the unnecessary local declaration so the update reaches the file-scope object.',
    explanation:
      'The local samples hid the outer samples. Each call changed a temporary value and the reporting code read the untouched counter.',
  }),
  'c-define': lab({
    before: c`#define FRAME_BYTES 2 + 1`,
    body: c`    int total = 4 * FRAME_BYTES;
    serialPrintInt(total);
    serialPrint("\n");`,
    fix: ['FRAME_BYTES 2 + 1', 'FRAME_BYTES (2 + 1)'],
    goal: '12\n',
    prompt:
      'The UART sends four packets. Each has two data bytes and one checksum byte. Fix the macro so the total includes every checksum.',
    hint: 'Write out the full expression after substitution. Group the entire sum in parentheses.',
    explanation:
      'A macro substitutes tokens. The ungrouped expression became 4 * 2 + 1. Parentheses keep the three bytes together for each of the four packets.',
  }),
  'c-enum': lab({
    before: c`enum Mode { READY, FAILED };`,
    body: c`    enum Mode mode = READY;
    switch (mode) {
    case READY:
        serialPrint("Green\n");
    case FAILED:
        serialPrint("Red\n");
        break;
    }`,
    fix: ['    case FAILED:', '        break;\n    case FAILED:'],
    goal: 'Green\n',
    prompt:
      'The display shows two colors for a single mode. Restore the missing control statement inside the switch.',
    hint: 'Changing the value of mode is unnecessary. Look at how the final case ends.',
    explanation:
      'A switch jumps to the matching case and continues until a break or the end of the switch. The missing break made the next message print too.',
  }),
  'c-boundaries': lab({
    before: c`int valid(int code) {
    return code >= 0 && code <= 4096;
}`,
    body: c`    int codes[] = {-1, 0, 4095, 4096};
    for (int i = 0; i < 4; i++) {
        serialPrintInt(codes[i]);
        serialPrint(valid(codes[i]) ? " valid\n" : " invalid\n");
    }`,
    fix: ['<= 4096', '<= 4095'],
    goal: '-1 invalid\n0 valid\n4095 valid\n4096 invalid\n',
    prompt:
      'An ADC code is valid from 0 through 4095. One of the four test cases gets the wrong verdict. Fix the function so it rejects the first code above the legal range.',
    hint: 'There are 4096 possible readings. The first is zero. Check the comparison at the upper boundary.',
    explanation:
      'A 12-bit ADC has 4096 codes numbered 0 through 4095. The pair 4095 and 4096 checks exactly where the verdict must change.',
  }),
  'c-queue': lab({
    body: c`    char ring[] = {'R', 'M', 'A'};
    int readAt = 2;
    for (int i = 0; i < 3; i++) {
        serialWrite(ring[readAt]);
        readAt = (readAt + 1) % 2;
    }
    serialPrint("\n");`,
    fix: ['% 2;', '% 3;'],
    goal: 'ARM\n',
    prompt:
      'The oldest byte sits at slot 2. Print all three bytes in arrival order. The read position wraps too soon.',
    hint: 'The last index is 2. The divisor in a wrap calculation must equal the number of slots.',
    explanation:
      'The three slots are numbered 0, 1 and 2. Modulo three maps the position after 2 to 0. The correct sequence of indexes is 2, 0, 1.',
  }),
  'c-registers': lab({
    before: c`int change(int current, int previous) {
    return current - previous;
}`,
    body: c`    int delta = change(18, 26);
    serialPrintInt(delta);
    serialPrint("\n");`,
    fix: ['change(18, 26)', 'change(26, 18)'],
    goal: '8\n',
    prompt:
      'A temperature rose from 18 to 26 degrees. The log shows a negative change. Fix the caller without editing the helper.',
    hint: 'At the call, inspect R0 and R1. The first parameter represents the new temperature.',
    explanation:
      'Both arguments have the same type. The compiler cannot tell that the caller reversed their roles. Supplying the new reading first produces 26 minus 18.',
  }),
}
