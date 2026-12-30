// The learner sees two complete main.c files. Build the solution from the
// starter so the only differences are the edits described by the exercise.
const c = String.raw

function lesson({ before = '', body, edits, walkthrough, ...details }) {
  const prefix = before ? before + '\n\n' : ''
  const source =
    '#include "lab.h"\n\n' +
    prefix +
    'int main(void) {\n    serialBegin(115200);\n' +
    body +
    '\n    return 0;\n}\n'
  const lines = source.split('\n')
  let solution = source
  for (const [from, to] of edits) {
    if (!solution.includes(from)) throw new Error(details.id + ' missing solution edit ' + from)
    solution = solution.replace(from, to)
  }
  return {
    sensor: 'none',
    ...details,
    source,
    solution,
    walkthrough: walkthrough.map(([fragment, text]) => {
      const line = 1 + lines.findIndex((l) => l.includes(fragment))
      if (!line) throw new Error(details.id + ' missing line ' + fragment)
      return { line, text }
    }),
  }
}

export const cLessons = [
  lesson({
    id: 'c-hello',
    title: 'Hello, STM32!',
    topic: 'Your first program',
    minutes: 5,
    description: 'Make the board send you a greeting. You can start by changing just one word.',
    concept:
      'A program is a set of instructions. You write them in a language called C. When you choose Run, a compiler translates your C into instructions the simulated board can execute.',
    body: c`    serialPrint("Hello, STM32!\n");`,
    expected: 'Hello, STM32!\n',
    walkthrough: [
      [
        '#include',
        'This brings in lab.h, a file that tells the compiler which board functions you can use.',
      ],
      [
        'int main',
        'A function is a named group of instructions. Your program starts in main. The braces { } enclose its instructions.',
      ],
      [
        'serialBegin',
        'Calling a function tells it to do its job. This call starts the connection to Serial monitor. The number in parentheses sets the speed.',
      ],
      [
        'serialPrint',
        c`The board sends the text inside the quotes. The two characters \n tell it to start a new line. The final semicolon ends this instruction.`,
      ],
      ['return 0', 'The program ends here. A result of zero means success. Seeing Finished is normal.'],
    ],
    steps: [
      'Choose Run. Look in Serial monitor for the greeting. You can run this program as many times as you like.',
      'Find the same greeting in main.c. Look closely at which characters appear on the screen and which belong to the C instruction.',
    ],
    challenge: 'Make the board say Hello, C! with the same comma, space and exclamation mark.',
    hint: 'Inside the double quotes, replace only STM32 with C. Leave the rest of the line alone.',
    edits: [['Hello, STM32!', 'Hello, C!']],
    goal: 'Hello, C!\n',
    question: 'Where do you type a new greeting?',
    choices: ['Between the double quotes', 'Inside the name main', 'In place of 115200'],
    answer: 0,
    explanation:
      'Double quotes mark the beginning and end of text in C. The text between them is called a string.',
  }),
  lesson({
    id: 'c-lines',
    title: 'Print two lines',
    topic: 'Order and comments',
    minutes: 5,
    description:
      'Build a startup message one piece at a time. Three print instructions can produce two lines.',
    concept: c`The board follows the instructions in main from top to bottom. A statement is a complete instruction. Moving to a new line in the editor makes the code easier to read. The \n inside a string controls the output.`,
    body: c`    // Tell the operator what happened.
    serialPrint("Power");
    serialPrint(" on\n");
    serialPrint("Ready\n");`,
    expected: 'Power on\nReady\n',
    walkthrough: [
      [
        '// Tell',
        'A comment begins with two slashes. The compiler ignores the rest of that line. Use comments to leave notes for people.',
      ],
      ['"Power"', 'This call prints five letters. It leaves the cursor just after the r.'],
      ['" on', 'There is a space before on. This call finishes the first line.'],
      ['"Ready', 'Ready begins on the next line because the previous call ended with a newline.'],
    ],
    steps: [
      'Read the three strings in order. Predict where the space and the line break will go, then run.',
      'Change the comment and run again. Check that the serial text stays the same.',
    ],
    challenge:
      'Move the Ready line above Power on. Keep all three calls and the space between Power and on.',
    hint: 'Move the entire statement that prints Ready above the statement that prints Power.',
    edits: [
      [
        c`    serialPrint("Power");
    serialPrint(" on\n");
    serialPrint("Ready\n");`,
        c`    serialPrint("Ready\n");
    serialPrint("Power");
    serialPrint(" on\n");`,
      ],
    ],
    goal: 'Ready\nPower on\n',
    question: 'How do you make the board start a fresh line after a word?',
    choices: ['Add a comment', c`Put \n after the word inside its quotes`, 'Indent the next statement'],
    answer: 1,
    explanation:
      'A newline is a character sent to the monitor. Spaces at the start of C statements only affect the layout of your source file.',
  }),
  lesson({
    id: 'c-variable',
    title: 'Give a number a name',
    topic: 'Integer variables',
    minutes: 6,
    description: 'Store a number and print it beside a label. Then change the number in one place.',
    concept:
      'A variable is a named place to store a value. Its type tells C what kind of value it holds. The type int stores whole numbers, including zero and negative numbers.',
    body: c`    int samples = 4;
    serialPrint("Samples = ");
    serialPrintInt(samples);
    serialPrint("\n");`,
    expected: 'Samples = 4\n',
    walkthrough: [
      [
        'int samples',
        'This declaration creates a variable named samples and gives it the starting value 4.',
      ],
      ['"Samples', 'The label is a string. C sends the uppercase S and the spaces exactly as written.'],
      [
        'serialPrintInt',
        'The name samples appears without quotes. C reads its value and serialPrintInt prints the digits.',
      ],
      [c`"\n"`, 'Finish the line after the digits.'],
    ],
    steps: [
      'Run the program. Compare the spelling of the variable with the text of the label. C cares about capital letters in names.',
      'Try a starting value of 0. Check that the label stays the same and only the digits change.',
    ],
    challenge:
      'Set the starting number of samples to 12. Keep the label and the call to serialPrintInt.',
    hint: 'Edit the number on the line beginning with int samples. Numbers used for calculations go outside quotes.',
    edits: [['samples = 4', 'samples = 12']],
    goal: 'Samples = 12\n',
    question: 'If samples holds 9, what does serialPrintInt(samples) send?',
    choices: ['The word samples', 'The letters int', 'The digit 9'],
    answer: 2,
    explanation: 'The variable name gives the program a way to retrieve the stored number.',
  }),
  lesson({
    id: 'c-assignment',
    title: 'Update a counter',
    topic: 'Assignment',
    minutes: 6,
    description: 'Watch one variable hold two different values during the same run.',
    concept:
      'A single equals sign stores a value. C works out the right-hand side first, then puts the result in the variable on the left. The previous value is replaced.',
    body: c`    int count = 3;
    serialPrintInt(count);
    serialPrint("\n");

    count = count + 2;
    serialPrintInt(count);
    serialPrint("\n");`,
    expected: '3\n5\n',
    walkthrough: [
      ['int count', 'Declare count once. Its initial value is 3.'],
      ['serialPrintInt', 'This first print reads the value before the update.'],
      [
        'count = count',
        'Read 3, add 2 to get 5, then store 5 back in count. The next print reads the new value.',
      ],
    ],
    steps: [
      'Write down what count holds before and after the assignment. Run and compare both lines.',
      'Run a second time. The declaration in main gives count its starting value again.',
    ],
    challenge: 'After adding 2, double the new count by adding it to itself. Keep both prints in place.',
    hint: 'Insert count = count + count on its own line after the existing addition. End the new statement with a semicolon.',
    edits: [['count = count + 2;', 'count = count + 2;\n    count = count + count;']],
    goal: '3\n10\n',
    question: 'If count holds 8, what will it hold after count = count - 3?',
    choices: ['3', '5', '8'],
    answer: 1,
    explanation:
      'The right side produces 8 minus 3. Assignment stores the result, 5, in the same variable.',
  }),
  lesson({
    id: 'c-math',
    title: 'Count the bytes',
    topic: 'Arithmetic',
    minutes: 6,
    description:
      'A byte is a unit of data. Each reading needs four bytes. How much space will three readings and one two-byte label take?',
    concept:
      'An expression combines values to produce another value. In C, * multiplies, + adds and - subtracts. Multiplication happens before addition. Parentheses let you group the calculation you want first.',
    body: c`    int readings = 3;
    int bytes = 4;
    int label = 2;
    int total = readings * bytes + label;

    serialPrintInt(total);
    serialPrint(" bytes\n");`,
    expected: '14 bytes\n',
    walkthrough: [
      [
        'int readings',
        'Keep the number of readings, their size and the label size in separate variables.',
      ],
      [
        'int total',
        'Three groups of four bytes make twelve. Add one label of two bytes to reach fourteen.',
      ],
      [
        'serialPrintInt',
        'Print the result of the calculation. The second call adds a space and the unit.',
      ],
    ],
    steps: [
      'Work out the total on paper, then run and compare.',
      'Imagine every reading needs its own label. Work out the size of one labeled reading first.',
    ],
    challenge: 'Change only the expression for total so every reading has its own two-byte label.',
    hint: 'Group bytes + label inside parentheses before multiplying by readings.',
    edits: [['readings * bytes + label', 'readings * (bytes + label)']],
    goal: '18 bytes\n',
    question: 'What is the value of 2 + 3 * 4?',
    choices: ['14', '20', '24'],
    answer: 0,
    explanation: 'Multiply 3 by 4 first, then add 2. To calculate 20 you would write (2 + 3) * 4.',
  }),
  lesson({
    id: 'c-division',
    title: 'Split a time reading',
    topic: 'Division and remainder',
    minutes: 7,
    description: 'Convert a number of seconds into whole minutes and the seconds left over.',
    concept:
      'Dividing two integers with / drops the fractional part toward zero. The % operator gives the remainder. For positive times these operations tell you how many full groups fit and what remains. The divisor must be nonzero.',
    body: c`    int seconds = 137;
    int minutes = seconds / 60;
    int left = seconds % 60;

    serialPrintInt(minutes);
    serialPrint(" min ");
    serialPrintInt(left);
    serialPrint(" s\n");`,
    expected: '2 min 17 s\n',
    walkthrough: [
      ['seconds =', 'This variable holds the entire duration in seconds.'],
      ['int minutes', 'Two complete minutes fit into 137 seconds. Integer division produces 2.'],
      ['int left', 'Two minutes use 120 seconds. Subtracting them leaves 17.'],
      ['serialPrintInt(minutes)', 'The next four statements alternate numbers and labels on one line.'],
    ],
    steps: [
      'Run the example, then try 59, 60 and 61 seconds. Predict both numbers before each run.',
      'Check your result by multiplying the minutes by 60 and adding the remainder.',
    ],
    challenge:
      'Find the starting value of seconds that makes the program report 9 min 7 s. Keep both calculations.',
    hint: 'Use an expression made from 9 complete groups of 60 plus 7 extra seconds.',
    edits: [['seconds = 137', 'seconds = 9 * 60 + 7']],
    goal: '9 min 7 s\n',
    question: 'What does 125 % 60 give?',
    choices: ['2', '65', '5'],
    answer: 2,
    explanation:
      'Two groups of 60 fit, leaving 5. The / operator gives the group count and % gives the leftover amount.',
  }),
  lesson({
    id: 'c-if',
    title: 'Decide when to warn',
    topic: 'if and else',
    minutes: 7,
    description:
      'Make a temperature alarm choose between two messages. Test the exact point where the choice changes.',
    concept:
      'A condition is a question with a true or false answer. A comparison such as temperature > limit gives 1 for true and 0 for false. The if block runs when true. Otherwise the else block runs.',
    body: c`    int temperature = 30;
    int limit = 30;

    if (temperature > limit) {
        serialPrint("Hot\n");
    } else {
        serialPrint("OK\n");
    }`,
    expected: 'OK\n',
    walkthrough: [
      ['int temperature', 'Start with a fixed reading so it is easy to repeat the test.'],
      ['if (', 'The symbol > means greater than. Equal numbers make this comparison false.'],
      ['"Hot', 'Only a true condition reaches this statement.'],
      ['else', 'The braces after else hold the other path. At exactly 30 the board prints OK.'],
    ],
    steps: [
      'Predict the message at 29, 30 and 31 degrees. Change temperature and run once for each value.',
      'Put temperature back at 30. A single input right at the limit can reveal a mistake that other values miss.',
    ],
    challenge: 'Warn at 30 degrees and above. Keep both variables at 30 for the check.',
    hint: 'The operator >= means greater than or equal to. Change the comparison in the if line.',
    edits: [['temperature > limit', 'temperature >= limit']],
    goal: 'Hot\n',
    question: 'Which comparison is true when temperature and limit are equal?',
    choices: ['temperature > limit', 'temperature >= limit', 'temperature < limit'],
    answer: 1,
    explanation: 'The extra equals sign includes the limit itself. A strict comparison excludes it.',
  }),
  lesson({
    id: 'c-logic',
    title: 'Combine two conditions',
    topic: 'Logical operators',
    minutes: 8,
    description:
      'A lamp can respond to darkness, motion or both. Write a rule that says which conditions matter.',
    concept:
      'Use == to ask whether two values are equal. A single = stores a value. Join two conditions with && to require both, or with || to accept either one. The symbol < means less than.',
    body: c`    int light = 70;
    int motion = 1;
    if (light < 30 && motion == 1) {
        serialPrint("Lamp on\n");
    } else {
        serialPrint("Lamp off\n");
    }`,
    expected: 'Lamp off\n',
    walkthrough: [
      [
        'int light',
        'Use 70 for a bright room and 1 for detected motion. These are sample numbers you can edit.',
      ],
      [
        'if (',
        '70 is above the darkness threshold. The first comparison is false, so the pair joined by && cannot be true.',
      ],
      ['else', 'The program reaches this path whenever one or both requirements fail.'],
    ],
    steps: [
      'Try light values of 10 and 70, each with motion at 0 and 1. Which pair turns the lamp on?',
      'Restore light to 70 and motion to 1 before changing the rule.',
    ],
    challenge: 'Turn on the lamp when it is dark or motion is detected, including when both are true.',
    hint: 'Replace the two ampersands with two vertical bars. Leave both comparisons in place.',
    edits: [['&&', '||']],
    goal: 'Lamp on\n',
    question: 'With the original && rule, which inputs turn on the lamp?',
    choices: ['Light 70 and motion 1', 'Light 10 and motion 0', 'Light 10 and motion 1'],
    answer: 2,
    explanation:
      'The reading must be below 30 and motion must equal 1. Only the last pair satisfies both comparisons.',
  }),
  lesson({
    id: 'c-while',
    title: 'Count down to zero',
    topic: 'while loops',
    minutes: 7,
    description:
      'Repeat a few statements until a counter reaches zero. Predict how many times the body runs.',
    concept:
      'A loop repeats a block of instructions. A while loop checks its condition before every pass. A pass through the body is called an iteration. A changing counter can make the loop stop.',
    body: c`    int left = 3;
    while (left > 0) {
        serialPrintInt(left);
        serialPrint("\n");
        left = left - 1;
    }
    serialPrint("Go!\n");`,
    expected: '3\n2\n1\nGo!\n',
    walkthrough: [
      ['int left', 'Give the counter an initial value before entering the loop.'],
      ['while (', 'Check left before printing. If it is zero, continue after the closing brace.'],
      ['left = left', 'Subtract 1 on each pass. This moves the counter toward the stopping point.'],
      ['"Go!', 'This statement lies outside the loop, so it runs once after the countdown.'],
    ],
    steps: [
      'Follow the counter through 3, 2, 1 and 0. Run and check which values were printed.',
      'Set left to 0. Confirm that the program skips the loop body and still says Go!',
    ],
    challenge: 'Count down from 6 in steps of 2. Print 6, 4 and 2 on separate lines, then Go!',
    hint: 'Change both the starting value and the amount subtracted on each pass.',
    edits: [
      ['left = 3', 'left = 6'],
      ['left - 1', 'left - 2'],
    ],
    goal: '6\n4\n2\nGo!\n',
    question: 'What happens if left starts at 3 and the subtraction is removed?',
    choices: ['The loop keeps printing 3', 'The program counts faster', 'The loop runs once'],
    answer: 0,
    explanation:
      'Nothing changes left, so the condition stays true. In PinLab you can pause a program that keeps running.',
  }),
  lesson({
    id: 'c-for',
    title: 'Add a sequence of numbers',
    topic: 'for loops',
    minutes: 8,
    description: 'Build a running total while counting from 1 through 4.',
    concept:
      'A for loop collects three jobs in one line. The first part sets a starting value, the second tests whether to continue and the third updates the counter after each pass.',
    body: c`    int total = 0;
    for (int n = 1; n <= 4; n = n + 1) {
        total = total + n;
    }
    serialPrintInt(total);
    serialPrint("\n");`,
    expected: '10\n',
    walkthrough: [
      ['int total', 'Declare total outside the loop so the program can use it after the loop ends.'],
      ['for (', 'Start n at 1. The <= comparison includes 4. Increase n by 1 after the body runs.'],
      ['total = total', 'Add the current n to the previous total. Its values become 1, 3, 6 and 10.'],
      ['serialPrintInt', 'Only the final total appears because this call follows the loop.'],
    ],
    steps: [
      'Make two columns on paper for n and total. Fill in one row for each pass, then run your code.',
      'Change <= to < and run. Which number did the loop leave out? Restore <= afterward.',
    ],
    challenge: 'Add only the even numbers 2, 4, 6 and 8. Keep the line inside the loop unchanged.',
    hint: 'Start n at 2, include 8 in the range and increase n by 2 each time.',
    edits: [['n = 1; n <= 4; n = n + 1', 'n = 2; n <= 8; n = n + 2']],
    goal: '20\n',
    question: 'When does the update n = n + 1 run?',
    choices: [
      'After each pass through the body',
      'Once before the first test',
      'Only after the loop ends',
    ],
    answer: 0,
    explanation:
      'The loop body uses the current counter. Then the update runs, followed by the next test.',
  }),
  lesson({
    id: 'c-function',
    title: 'Write your own function',
    topic: 'Parameters and results',
    minutes: 8,
    description: 'Turn minutes into seconds with a function that you can call from different places.',
    concept:
      'A function performs a named job. A parameter is a local name for an input. An argument is the actual value supplied by a call. A return statement sends a result back to the caller.',
    before: c`int to_seconds(int minutes) {
    return minutes * 60;
}`,
    body: c`    int time = to_seconds(2);
    serialPrintInt(time);
    serialPrint(" s\n");`,
    expected: '120 s\n',
    walkthrough: [
      [
        'int to_seconds',
        'The first int says the result is a whole number. Inside the parentheses, int minutes gives this function one input.',
      ],
      [
        'return minutes',
        'Multiply the input by 60 and send that result back to the place that called the function.',
      ],
      [
        'int main',
        'Execution still starts in main. The word void inside its parentheses means main takes no arguments here.',
      ],
      [
        'int time',
        'Call to_seconds with 2. A copy of 2 becomes minutes. The returned 120 becomes time.',
      ],
    ],
    steps: [
      'Run once with 2, then call to_seconds with 5. Check that the conversion works for both inputs.',
      'Trace the call on paper. Draw one arrow from main to the function and one back carrying the result.',
    ],
    challenge:
      'Give to_seconds a second parameter named extra. Add these seconds to the result and call the function with 2 minutes and 15 extra seconds.',
    hint: 'Separate parameters with a comma. The definition needs a type for each parameter. The call needs two numbers in the same order.',
    edits: [
      ['to_seconds(int minutes)', 'to_seconds(int minutes, int extra)'],
      ['minutes * 60;', 'minutes * 60 + extra;'],
      ['to_seconds(2)', 'to_seconds(2, 15)'],
    ],
    goal: '135 s\n',
    question: 'What does the original to_seconds(3) return?',
    choices: ['3', '180', '60'],
    answer: 1,
    explanation: 'The function receives 3 as its minutes parameter and returns the product of 3 and 60.',
  }),
  lesson({
    id: 'c-array',
    title: 'Average four readings',
    topic: 'Arrays and indexes',
    minutes: 9,
    description: 'Keep several numbers under one name, then visit each number with a loop.',
    concept:
      'An array holds a fixed number of values of one type. Each position has a number called an index. C starts counting positions at zero. In a four-item array the valid indexes are 0, 1, 2 and 3.',
    body: c`    int readings[4] = {19, 21, 20, 24};
    int sum = 0;
    for (int i = 0; i < 4; i = i + 1) {
        sum = sum + readings[i];
    }
    int average = sum / 4;
    serialPrintInt(average);
    serialPrint(" C\n");`,
    expected: '21 C\n',
    walkthrough: [
      [
        'int readings',
        'The 4 in this declaration gives the array length. The numbers between braces are the starting values.',
      ],
      [
        'for (',
        'The loop starts at 0 and stops before 4. Using index 4 would go outside the array. C does not check the bounds for you.',
      ],
      ['sum = sum', 'On each pass, i selects one reading. The four values add up to 84.'],
      [
        'int average',
        'Divide the sum by the number of readings used. The result is a whole number of degrees.',
      ],
    ],
    steps: [
      'Label each reading with its index. Before you run, add the numbers and divide by four.',
      'Change only the last reading from 24 to 28. Predict how the average moves. Restore 24 afterward.',
    ],
    challenge: 'Average only the last two readings, 20 and 24, using the same array and loop.',
    hint: 'Begin at index 2, keep the test i < 4 and divide the final sum by the two readings used.',
    edits: [
      ['int i = 0', 'int i = 2'],
      ['sum / 4', 'sum / 2'],
    ],
    goal: '22 C\n',
    question: 'Which expression reads the last item in the original array?',
    choices: ['readings[4]', 'readings[1]', 'readings[3]'],
    answer: 2,
    explanation:
      'Four consecutive indexes starting at zero end at three. The expression readings[3] reads 24.',
  }),
  lesson({
    id: 'c-string',
    title: 'Edit a word one letter at a time',
    topic: 'Characters and strings',
    minutes: 8,
    description: 'Change the first letter of a word in memory and send the updated text.',
    concept: c`The type char can hold one simple character such as 'L'. A C string is a sequence of characters ending with a zero byte written '\0'. Double quotes create a string. Single quotes describe one character here.`,
    body: c`    char word[] = "lamp";
    word[0] = 'L';
    serialPrint(word);
    serialPrint("\n");`,
    expected: 'Lamp\n',
    walkthrough: [
      [
        'char word',
        c`C creates a writable copy with room for l, a, m, p and the final '\0'. Empty brackets let it calculate the length.`,
      ],
      [
        'word[0]',
        'Index 0 selects the first character. Replace it with uppercase L. The remaining characters stay in place.',
      ],
      [
        'serialPrint(word)',
        'The function reads the array until it finds the terminating zero. Keep that final zero intact.',
      ],
    ],
    steps: [
      'Run the program. Compare the original lowercase word with what appears on the monitor.',
      'Change only the first letter to a different character using single quotes. Run and check the result, then put L back.',
    ],
    challenge:
      'Keep the original lowercase starting word. Use three more assignments to print it entirely in uppercase.',
    hint: "Assign 'A', 'M' and 'P' to indexes 1, 2 and 3 before serialPrint reads word.",
    edits: [
      [
        "word[0] = 'L';",
        c`word[0] = 'L';
    word[1] = 'A';
    word[2] = 'M';
    word[3] = 'P';`,
      ],
    ],
    goal: 'LAMP\n',
    question: 'How many char positions are used to store the string "lamp" including its ending?',
    choices: ['4', '5', '3'],
    answer: 1,
    explanation:
      'The four visible letters use four positions. A fifth holds the zero that marks the end of the string.',
  }),
  lesson({
    id: 'c-struct',
    title: 'Group a sensor reading',
    topic: 'Structures',
    minutes: 8,
    description:
      'Keep a temperature and a humidity reading together. Give each value a descriptive name.',
    concept:
      'A structure groups related values in one object. Each named part is called a member. The structure definition describes the members. A variable of that type holds actual values.',
    before: c`struct Reading {
    int temperature;
    int humidity;
};`,
    body: c`    struct Reading room = {21, 53};
    serialPrintInt(room.temperature);
    serialPrint(" C\n");`,
    expected: '21 C\n',
    walkthrough: [
      [
        'struct Reading {',
        'This defines a new type with two integer members. Notice the semicolon after the closing brace of the type definition.',
      ],
      [
        'struct Reading room',
        'Create one variable named room. The values follow the order of the members, with temperature first and humidity second.',
      ],
      ['room.temperature', 'A dot selects one member of a structure. Here it retrieves the number 21.'],
    ],
    steps: [
      'Change the second number only. Run and check whether the printed temperature changes.',
      'Try printing room.humidity in place of room.temperature. Which unit should accompany that value? Restore the original lines.',
    ],
    challenge:
      'Keep the temperature line. Print the humidity from room on a second line followed immediately by a percent sign.',
    hint: 'Use serialPrintInt with room.humidity and a second call to serialPrint for the percent sign and newline.',
    edits: [
      [
        c`serialPrint(" C\n");`,
        c`serialPrint(" C\n");
    serialPrintInt(room.humidity);
    serialPrint("%\n");`,
      ],
    ],
    goal: '21 C\n53%\n',
    question: 'Which expression reads the humidity stored in room?',
    choices: ['room.humidity', 'Reading.room', 'humidity.room'],
    answer: 0,
    explanation: 'Put the variable name before the dot and the member name after it.',
  }),
  lesson({
    id: 'c-pointer',
    title: 'Change a value through its address',
    topic: 'Pointers',
    minutes: 11,
    description:
      'Let a function update a variable that belongs to main. Follow the number 7 as it changes to 8.',
    concept:
      'A variable lives at a location in memory. An address identifies that location. A pointer is a value that holds an address. Passing the address of a variable lets a function reach the original variable.',
    before: c`void add_one(int *p) {
    *p = *p + 1;
}`,
    body: c`    int count = 7;
    add_one(&count);
    serialPrintInt(count);
    serialPrint("\n");`,
    expected: '8\n',
    walkthrough: [
      [
        'void add_one',
        'The first word void says this function returns no value. In a declaration, int *p means p holds the address of an int.',
      ],
      [
        '*p =',
        'In an expression, *p accesses the integer at that address. Read it, add one and write the result back to the same location.',
      ],
      ['int count', 'Create a real integer and set it to 7 before taking its address.'],
      [
        'add_one(&count)',
        'The & operator here gets the address of count. The function receives a copy of that address and updates count itself.',
      ],
    ],
    steps: [
      'Draw a box named count containing 7. Draw an arrow named p pointing to that box. Change the number in the box when you reach *p = *p + 1.',
      'Run and compare the output. Only use pointers to valid objects that still exist. Keep &count as the argument.',
    ],
    challenge: 'Keep the function unchanged. Call it a total of three times before printing count.',
    hint: 'Repeat the existing add_one call twice more between the declaration of count and the print statement.',
    edits: [
      [
        'add_one(&count);',
        c`add_one(&count);
    add_one(&count);
    add_one(&count);`,
      ],
    ],
    goal: '10\n',
    question: 'What does the expression &count give the function?',
    choices: ['A copy of the number 7', 'The size of an integer', 'The address of count'],
    answer: 2,
    explanation:
      'The pointer receives the location of count. Using *p then lets the function read and change the integer stored there.',
  }),
  lesson({
    id: 'c-width',
    title: 'Choose a counter size',
    topic: 'Unsigned integers',
    minutes: 7,
    description: 'What happens when an eight-bit counter goes one step beyond 255?',
    concept:
      'A bit has two possible values, zero and one. Eight bits make a byte. An unsigned integer stores zero and positive values. The name uint8_t means an unsigned integer with exactly eight bits.',
    body: c`    uint8_t count = 255;
    serialPrintInt(count);
    serialPrint("\n");

    count = count + 1;
    serialPrintInt(count);
    serialPrint("\n");`,
    expected: '255\n0\n',
    walkthrough: [
      [
        'uint8_t count',
        'The kit includes the standard fixed-width types through lab.h. Eight bits give 256 different values, from 0 to 255.',
      ],
      ['serialPrintInt', 'Print the largest value that fits in this counter.'],
      [
        'count = count',
        'C calculates 256 using an int. Storing that value back into an eight-bit unsigned variable wraps it around to zero.',
      ],
    ],
    steps: [
      'Run with 255, then try starting at 254. Which addition changes the stored result to zero?',
      'Restore 255. Think about how many bits a counter needs if it must count up to 1000.',
    ],
    challenge:
      'Change the type to uint16_t so the counter can store 256. Leave the start and the addition unchanged.',
    hint: 'Only the type name on the first line inside main after serialBegin needs to change.',
    edits: [['uint8_t count', 'uint16_t count']],
    goal: '255\n256\n',
    question: 'What is the smallest possible value of a uint8_t?',
    choices: ['0', '−128', '1'],
    answer: 0,
    explanation:
      'All 256 bit patterns represent values from 0 to 255. Unsigned conversions wrap around. Signed integer overflow has different rules and must be avoided.',
  }),
  lesson({
    id: 'c-bits',
    title: 'Store several switches in one number',
    topic: 'Bit masks',
    minutes: 11,
    description: 'Use one bit per switch. Turn on a lamp and a fan without losing either setting.',
    concept:
      'Binary writes a number using only 0 and 1. From the right, bit positions 0, 1 and 2 have values 1, 2 and 4. A mask is a number that selects particular bit positions.',
    body: c`    unsigned lamp = 1u << 0;
    unsigned fan = 1u << 2;
    unsigned flags = lamp | fan;

    serialPrintInt(flags);
    serialPrint("\n");
    if (flags & fan) {
        serialPrint("Fan on\n");
    }`,
    expected: '5\nFan on\n',
    walkthrough: [
      [
        'unsigned lamp',
        'The u makes 1u unsigned. The << operator moves its one bit left by the amount on the right. A shift of zero keeps the value 1.',
      ],
      ['unsigned fan', 'Moving the bit left by two places gives the binary digits 100, worth 4.'],
      [
        'unsigned flags',
        'A single | combines bits from either side. The result has bits 0 and 2 set, giving binary 101, or 5.',
      ],
      [
        'if (flags',
        'A single & between two numbers keeps only bits set in both. The result here is 4. In an if condition any nonzero value is true.',
      ],
    ],
    steps: [
      'Write 001 for lamp and 100 for fan. Combine each column with | to predict the result. Run to check.',
      'Try using lamp alone for flags. The fan test now gives zero. Restore the original combination.',
    ],
    challenge:
      'Add a third switch named pump at bit 1. Include it in flags along with lamp and fan. Keep the fan check.',
    hint: 'Make pump with 1u << 1. You can combine three masks by writing lamp | fan | pump.',
    edits: [
      [
        'unsigned flags = lamp | fan;',
        c`unsigned pump = 1u << 1;
    unsigned flags = lamp | fan | pump;`,
      ],
    ],
    goal: '7\nFan on\n',
    question: 'What is the value of 1u << 3?',
    choices: ['3', '6', '8'],
    answer: 2,
    explanation:
      'The bit moves three positions through values 1, 2, 4 and 8. This pattern is useful when selecting individual pins in board registers.',
  }),
  lesson({
    id: 'c-sensor',
    title: 'Read the position of a knob',
    topic: 'Analog input',
    minutes: 9,
    sensor: 'pot',
    description:
      'Use the potentiometer, an adjustable knob that changes voltage, to give your C program a value from the board.',
    concept:
      'PA0 means port A, pin 0. An analog-to-digital converter, or ADC, turns the voltage at that pin into a whole number. The kit maps 0 to 3.3 volts onto the 4096 possible readings from 0 to 4095.',
    body: c`    int raw = analogRead(PA0);
    int percent = (raw * 100 + 2047) / 4095;
    serialPrintInt(percent);
    serialPrint("%\n");`,
    expected: '50%\n',
    walkthrough: [
      [
        'int raw',
        'Take one sample from the knob on PA0. At its middle position the simulated ADC gives 2048.',
      ],
      [
        'int percent',
        'Multiply before dividing so the small fraction is preserved. Adding half the divisor, rounded down to 2047, rounds the final percentage to the nearest whole number.',
      ],
      [
        'serialPrintInt',
        'The first call sends the digits. The percent sign in the next string is plain text.',
      ],
    ],
    steps: [
      'Choose Circuit and set Position to 0%, 50% and 100%. Choose Run after each change. This program samples once and then finishes.',
      'Click the potentiometer to inspect its voltage and ADC code. Restore 50% before checking the challenge.',
    ],
    challenge:
      'Convert the reading to millivolts. There are 3300 mV at the top of the range. Print the number followed by a space and mV.',
    hint: 'Replace 100 with 3300 in the calculation. Rename percent to mv in both places and change the unit in the last string.',
    edits: [
      ['int percent = (raw * 100', 'int mv = (raw * 3300'],
      ['serialPrintInt(percent)', 'serialPrintInt(mv)'],
      [c`"%\n"`, c`" mV\n"`],
    ],
    goal: '1650 mV\n',
    question: 'Why does moving the knob after the program finishes leave the old text on screen?',
    choices: [
      'The program takes a single sample',
      'PA0 only accepts zero',
      'The serial monitor controls the knob',
    ],
    answer: 0,
    explanation:
      'The code calls analogRead once. Another run takes a fresh sample. Later board projects use loops to repeat that work continuously.',
  }),
  lesson({
    id: 'c-led',
    title: 'Drive the red LED',
    topic: 'Digital output',
    minutes: 9,
    sensor: 'light',
    description:
      'Combine a light reading with an if statement. Watch the red LED and check the message that explains the decision.',
    concept:
      'A digital output has two levels. In this kit LOW is near 0 volts and HIGH is near 3.3 volts. The red LED is connected to PB0 through a resistor. Driving PB0 HIGH lights it.',
    body: c`    pinMode(PB0, OUTPUT);
    int light = analogRead(PA0);

    if (light < 2048) {
        digitalWrite(PB0, HIGH);
        serialPrint("Lamp on\n");
    } else {
        digitalWrite(PB0, LOW);
        serialPrint("Lamp off\n");
    }`,
    expected: 'Lamp on\n',
    walkthrough: [
      ['pinMode', 'Configure port B, pin 0 to drive an output before writing a level.'],
      [
        'int light',
        'The photoresistor supplies the input voltage. More light gives a larger ADC reading in this kit.',
      ],
      [
        'if (light',
        'The midpoint of the 12-bit range is between 2047 and 2048. This comparison selects the darker half.',
      ],
      [
        'digitalWrite(PB0, HIGH)',
        'Set PB0 HIGH to turn the LED on. The other branch sets PB0 LOW and reports Lamp off.',
      ],
    ],
    steps: [
      'Choose Circuit and run at the default light level of 32%. Check that both the lamp and the printed message indicate on.',
      'Change the light level to 49%, then 50%. Run separately at each setting. Return to 32% before checking the challenge.',
    ],
    challenge:
      'Make a daylight indicator. Turn the LED on at or above the midpoint and off below it. Keep the messages consistent with the LED.',
    hint: 'Change just the comparison. A greater-than-or-equal test includes the code 2048.',
    edits: [['light < 2048', 'light >= 2048']],
    goal: 'Lamp off\n',
    question: 'Which statement tells the board that PB0 should drive an output?',
    choices: ['analogRead(PA0)', 'pinMode(PB0, OUTPUT)', 'serialPrint("Lamp on")'],
    answer: 1,
    explanation:
      'pinMode sets up the pin direction. digitalWrite then chooses the level driven by that pin.',
  }),
  lesson({
    id: 'c-bridge',
    title: 'Pass a pin configuration',
    topic: 'From C to STM32 HAL',
    minutes: 12,
    description:
      'Put structures, pointers and output pins together. Learn the C pattern you will see in ST’s hardware abstraction layer, called the HAL.',
    concept:
      'A configuration groups settings. A function can receive its address and use those settings to configure hardware. For a pointer named cfg, the expression cfg->pin reads the pin member of the structure it points to.',
    before: c`struct Output {
    unsigned pin;
    unsigned level;
};

void apply(struct Output *cfg) {
    pinMode(cfg->pin, OUTPUT);
    digitalWrite(cfg->pin, cfg->level);
    serialPrint("Level ");
    serialPrintInt(digitalRead(cfg->pin));
    serialPrint("\n");
}`,
    body: c`    struct Output lamp = {PB0, HIGH};
    apply(&lamp);`,
    expected: 'Level 1\n',
    walkthrough: [
      ['struct Output {', 'Define two settings, the pin to use and the level to drive.'],
      [
        'void apply',
        'The parameter cfg points to a structure. The arrow selects a member through that pointer.',
      ],
      [
        'digitalWrite',
        'After configuring the pin, drive the selected level. The next statements report the level read back with digitalRead.',
      ],
      [
        'struct Output lamp',
        'Create the configuration in main. It selects the red LED and the HIGH level.',
      ],
      [
        'apply(&lamp)',
        'Pass its address to apply. In the STM32 HAL blink lesson, look for a similar address passed to HAL_GPIO_Init.',
      ],
    ],
    steps: [
      'Start reading at main. Follow &lamp into apply. Predict the two values used by digitalWrite, then run.',
      'Change HIGH to LOW and run again. Compare the number in Serial monitor with the LED. Restore HIGH for the challenge.',
      'After this exercise, open Blink with STM32 HAL. Identify the GPIO_InitTypeDef structure and the &led argument. The HAL uses separate functions for setup and for changing the output.',
    ],
    challenge:
      'Apply the same lamp configuration three times. Start HIGH, set lamp.level to LOW, then set it back to HIGH. Report all three levels.',
    hint: 'After the first call, write lamp.level = LOW and call apply(&lamp) again. Repeat with HIGH. Each statement ends with a semicolon.',
    edits: [
      [
        'apply(&lamp);',
        c`apply(&lamp);
    lamp.level = LOW;
    apply(&lamp);
    lamp.level = HIGH;
    apply(&lamp);`,
      ],
    ],
    goal: 'Level 1\nLevel 0\nLevel 1\n',
    question: 'Inside apply, which expression accesses the level through the pointer cfg?',
    choices: ['cfg.level', 'cfg->level', '&level'],
    answer: 1,
    explanation:
      'Use a dot with a structure variable such as lamp. Use an arrow with a pointer to a structure such as cfg.',
  }),
  lesson({
    id: 'c-scope',
    title: 'Remember the last reading',
    topic: 'Scope and lifetime',
    minutes: 8,
    description:
      'A sensor reports 20, 23 and 21 degrees. A recorder should print the change since the last reading. Why does it keep printing the temperature itself?',
    concept:
      'Scope tells you where you can use a name. Lifetime tells you how long a value can be stored in an object. Both local variables below belong to report. Adding static to a local variable lets it keep its value between calls.',
    before: c`void report(int degrees) {
    int previous = 0;
    int change = degrees - previous;
    previous = degrees;
    serialPrintInt(change);
    serialPrint("\n");
}`,
    body: c`    report(20);
    report(23);
    report(21);`,
    expected: '20\n23\n21\n',
    walkthrough: [
      ['void report', 'Each call supplies a new reading through the parameter degrees.'],
      [
        'int previous',
        'Each call creates a fresh previous and initializes it to zero. This name is visible only from its declaration to the end of the function.',
      ],
      [
        'int change',
        'Subtract the previous reading. For the second reading we want 23 minus 20, which is 3.',
      ],
      [
        'previous = degrees',
        'We save the reading here. With the current declaration, that storage lasts only until report returns.',
      ],
      [
        'report(20)',
        'Start in main and trace all three calls. The first reading uses a baseline of zero.',
      ],
    ],
    steps: [
      'Write down the value of previous at the start and end of each call. Run to check the three changes.',
      'Try printing previous from main. Read the compiler message, then remove that line. Making previous static will still keep its name local to report.',
    ],
    challenge:
      'Keep the last reading between calls to report. Use zero as the initial baseline, then print the change from the preceding reading. Leave main unchanged.',
    hint: 'Put static before the type of the variable that needs to survive. Keep its initializer. The new change is calculated on every call.',
    edits: [['int previous = 0;', 'static int previous = 0;']],
    goal: '20\n3\n-2\n',
    question: 'After the fix, what would a fourth call report(21) print in the same run?',
    choices: ['21', '0', '−2'],
    answer: 1,
    explanation:
      'The third call saved 21. Subtracting it from the next 21 gives zero. Starting a fresh run initializes previous to zero again.',
  }),
  lesson({
    id: 'c-define',
    title: 'Switch diagnostic messages on',
    topic: 'Preprocessing and constants',
    minutes: 9,
    sensor: 'pot',
    description:
      'A technician wants to see the raw knob reading alongside the alarm message. Give the same program a quiet build and a diagnostic build.',
    concept:
      'Before compiling C, a preprocessor handles lines that begin with #. A macro gives a replacement for a name. Here #if uses that replacement to decide which lines to include. A const variable has a C type and cannot be reassigned.',
    before: c`#define SHOW_RAW 0`,
    body: c`    const int limit = 3000;
    int raw = analogRead(PA0);
#if SHOW_RAW
    serialPrint("Raw ");
    serialPrintInt(raw);
    serialPrint("\n");
#endif
    if (raw >= limit) {
        serialPrint("Warning\n");
    } else {
        serialPrint("Normal\n");
    }`,
    expected: 'Normal\n',
    walkthrough: [
      [
        '#define SHOW_RAW',
        'Define a macro that expands to 0. No semicolon is needed because this line gives the preprocessor an instruction.',
      ],
      [
        'const int limit',
        'Give the alarm threshold a name and a type. An assignment such as limit = 1000 later in main would be an error.',
      ],
      ['int raw', 'At the default knob position of 50%, the board reads 2048.'],
      [
        '#if SHOW_RAW',
        'With SHOW_RAW set to 0, the preprocessor leaves out the print calls up to #endif. Use 1 to include them in the compiled program.',
      ],
      [
        'if (raw',
        'This ordinary if runs on the board after it reads the knob. The warning starts exactly at the limit.',
      ],
    ],
    steps: [
      'Choose Circuit, set the knob to 100% and run. The alarm changes, but the raw reading stays hidden. Restore 50%.',
      'Change SHOW_RAW to 1 and run again. Find both the number and the message. Which decision happened before the program started?',
    ],
    challenge:
      'Enable raw readings and lower the alarm threshold to 2000. At the starting knob position the diagnostic should appear before the warning.',
    hint: 'Change the 0 on the #define line to 1. Set the initial value of limit to 2000. Leave the comparison alone.',
    edits: [
      ['#define SHOW_RAW 0', '#define SHOW_RAW 1'],
      ['limit = 3000', 'limit = 2000'],
    ],
    goal: 'Raw 2048\nWarning\n',
    question: 'With SHOW_RAW set to 0, when can turning the knob reveal the raw reading?',
    choices: ['At 100%', 'When raw equals limit', 'Never in that build'],
    answer: 2,
    explanation:
      'The preprocessor omitted the raw print calls. The board can still run the comparison and choose between the two alarm messages.',
  }),
  lesson({
    id: 'c-enum',
    title: 'Plan a sensor cycle',
    topic: 'Enums and state machines',
    minutes: 11,
    description:
      'A battery-powered sensor wakes to measure, sends a result and sleeps again. Sketch the order with messages before connecting the hardware.',
    concept:
      'A state describes what a device is doing now. An enum gives each state a name and an integer value. A state machine uses the current state to decide what to do and which state comes next.',
    before: c`enum Phase { SLEEP, MEASURE, SEND };`,
    body: c`    enum Phase state = SLEEP;
    for (int step = 0; step < 4; step++) {
        switch (state) {
        case SLEEP:
            serialPrint("Sleep\n");
            state = MEASURE;
            break;
        case MEASURE:
            serialPrint("Measure\n");
            state = SEND;
            break;
        case SEND:
            serialPrint("Send\n");
            state = SLEEP;
            break;
        }
    }`,
    expected: 'Sleep\nMeasure\nSend\nSleep\n',
    walkthrough: [
      [
        'enum Phase {',
        'Declare a type called enum Phase. C gives SLEEP the value 0, MEASURE the value 1 and SEND the value 2. We use the names throughout.',
      ],
      [
        'enum Phase state',
        'Start the device in SLEEP. The variable state remembers the current phase across loop passes.',
      ],
      ['for (int step', 'Run four passes. The shorthand step++ adds one to step after each pass.'],
      ['switch (state)', 'Jump to the case that matches state. On the first pass that is case SLEEP.'],
      ['state = MEASURE', 'Schedule the next phase. This assignment alone does not jump to its case.'],
      ['break;', 'Leave the switch here. The surrounding for loop still advances to its next pass.'],
      [
        'case SEND',
        'After reporting Send, the device goes back to SLEEP. These messages stand in for the actual hardware operations.',
      ],
    ],
    steps: [
      'Draw one circle per phase. Add an arrow for every assignment to state inside the switch. Trace four visits starting at SLEEP.',
      'Run and compare. Start at MEASURE instead and predict the fourth message. Restore SLEEP.',
    ],
    challenge:
      'Add a CHECK phase between MEASURE and SEND. Print Check during that phase. Run five passes so the last message shows the return to Sleep.',
    hint: 'Add CHECK to the enum. Have MEASURE select CHECK. Give case CHECK its own print, assignment to SEND and break. Increase the loop bound to 5.',
    edits: [
      ['SLEEP, MEASURE, SEND', 'SLEEP, MEASURE, CHECK, SEND'],
      ['step < 4', 'step < 5'],
      [
        'state = SEND;',
        c`state = CHECK;
            break;
        case CHECK:
            serialPrint("Check\n");
            state = SEND;`,
      ],
    ],
    goal: 'Sleep\nMeasure\nCheck\nSend\nSleep\n',
    question: 'What does break do in case MEASURE?',
    choices: ['Leaves the switch', 'Ends the program', 'Restarts at SLEEP'],
    answer: 0,
    explanation:
      'break exits the nearest enclosing switch or loop. Here the switch is inside the loop, so another pass can process the next state.',
  }),
  lesson({
    id: 'c-boundaries',
    title: 'Find a one-millivolt bug',
    topic: 'Boundary tests',
    minutes: 10,
    description:
      'A battery monitor should warn at 3300 mV or below. The starter has a small bug. Use three test readings to isolate it without waiting for a real battery to drain.',
    concept:
      'A unit test checks a small piece of code against a result you worked out independently. A boundary is where the required behavior changes. Try the exact limit and the closest value on each side.',
    before: c`int lowBattery(int mv) {
    return mv < 3300;
}

struct Test {
    int mv;
    int expected;
};`,
    body: c`    struct Test tests[] = {
        {3299, 1},
        {3300, 1},
        {3301, 0}
    };

    for (int i = 0; i < 3; i++) {
        int actual = lowBattery(tests[i].mv);
        serialPrintInt(tests[i].mv);
        if (actual == tests[i].expected) {
            serialPrint(" pass\n");
        } else {
            serialPrint(" FAIL\n");
        }
    }`,
    expected: '3299 pass\n3300 FAIL\n3301 pass\n',
    walkthrough: [
      [
        'return mv',
        'A comparison in C produces 1 for true and 0 for false. Here 1 means the alarm should sound.',
      ],
      ['struct Test {', 'Keep each simulated battery voltage and the expected alarm value together.'],
      [
        '{3300, 1}',
        'The written requirement includes 3300, so we expect an alarm at that exact voltage.',
      ],
      [
        'int actual',
        'Run the function on one row at a time. These numbers model the battery voltage in software.',
      ],
      [
        'if (actual',
        'Report whether the function agreed with the requirement. A FAIL here is a message from our test program, so the simulator can still show Finished.',
      ],
    ],
    steps: [
      'Cover the comparison in lowBattery. Use the requirement to predict the alarm at 3299, 3300 and 3301 mV.',
      'Run the starter. Find the failed row. Would testing only at 3000 and 3600 have caught the error?',
    ],
    challenge:
      'Fix lowBattery to include the limit. Keep all three test rows and both messages unchanged. Check that the tests now pass.',
    hint: 'Compare the meaning of less than with less than or equal to. Change the comparison inside the function that returns the alarm value.',
    edits: [['return mv < 3300;', 'return mv <= 3300;']],
    goal: '3299 pass\n3300 pass\n3301 pass\n',
    question: 'Why would using lowBattery itself to fill in expected weaken the test?',
    choices: [
      'It would slow the battery down',
      'The same bug could produce both answers',
      'C cannot store a comparison result',
    ],
    answer: 1,
    explanation:
      'A test needs an independent prediction. Otherwise the faulty function could agree with itself on every row.',
  }),
  lesson({
    id: 'c-queue',
    title: 'Buffer bytes for the UART',
    topic: 'Circular queues',
    minutes: 15,
    description:
      'Send POWER through the serial port using a small array. One byte gets refused. Work out when to send a waiting byte to make space.',
    concept:
      'A UART is the hardware that sends serial data here. A queue lets code collect bytes and send the oldest one first. In this circular queue, two indexes move around four slots. We keep one slot spare so the indexes can tell us when the queue is full.',
    before: c`#define SLOTS 4
char buffer[SLOTS];
int readAt = 0;
int writeAt = 0;

int enqueue(char byte) {
    int next = (writeAt + 1) % SLOTS;
    if (next == readAt) {
        return 0;
    }
    buffer[writeAt] = byte;
    writeAt = next;
    return 1;
}

int sendOne(void) {
    if (readAt == writeAt) {
        return 0;
    }
    serialWrite(buffer[readAt]);
    readAt = (readAt + 1) % SLOTS;
    return 1;
}`,
    body: c`    enqueue('P');
    enqueue('O');
    enqueue('W');
    sendOne();
    enqueue('E');
    int ok = enqueue('R');

    while (sendOne()) {
        // Keep sending until the queue is empty.
    }
    serialPrint("\n");
    if (ok == 0) {
        serialPrint("Queue full\n");
    }`,
    expected: 'POWE\nQueue full\n',
    walkthrough: [
      [
        'char buffer',
        'The array and its indexes are outside the functions. Both helpers share them. readAt identifies the oldest byte and writeAt the next insertion point.',
      ],
      [
        'int next',
        'The remainder operator % wraps the index. After slot 3, the calculation gives 4 % 4, which is 0.',
      ],
      [
        'if (next',
        'If advancing writeAt would catch readAt, refuse the byte by returning 0. This protects the waiting data.',
      ],
      ['buffer[writeAt]', 'Store one byte, advance writeAt and return 1 for success.'],
      [
        'if (readAt',
        'Equal indexes mean empty. Returning 0 stops the caller from sending any old data still in memory.',
      ],
      ['serialWrite', 'Send the oldest byte to Serial monitor. Move readAt forward to free its slot.'],
      [
        "enqueue('P')",
        'Start here in main. Single quotes select one character. The first three calls fill the usable slots.',
      ],
      [
        "enqueue('E')",
        'Sending P made space for E. E occupies slot 3 and writeAt wraps to 0. The remaining bytes are O, W and E.',
      ],
      [
        'int ok',
        'The queue is full again. Record whether R fit so we can report the failure after sending the waiting bytes.',
      ],
      [
        'while (sendOne()',
        'The condition calls sendOne each time. It keeps sending while the call returns 1 and stops on 0.',
      ],
    ],
    steps: [
      'Draw slots 0 to 3. Trace the two indexes as main adds P, O and W. The array can hold three waiting bytes with this design.',
      'Trace the first send and the attempt to add E and R. Run and check the message. The refused byte never went into the array.',
    ],
    challenge:
      'Send POWER in order without losing a byte. Keep the four slots and the full check. Add one call immediately before trying to enqueue R.',
    hint: 'O is waiting at slot 1. Send it with sendOne() so that readAt advances and slot 0 becomes available for R.',
    edits: [["int ok = enqueue('R');", "sendOne();\n    int ok = enqueue('R');"]],
    goal: 'POWER\n',
    question: 'With readAt at 2 and writeAt at 1, can this four-slot queue accept another byte?',
    choices: [
      'Yes, slot 1 is empty',
      'Yes, the array holds four waiting bytes',
      'No, the next write index would equal readAt',
    ],
    answer: 2,
    explanation:
      'The waiting bytes occupy slots 2, 3 and 0. Advancing writeAt to 2 would look like an empty queue, so enqueue refuses the new byte.',
  }),
  lesson({
    id: 'c-registers',
    title: 'Trace a C call on ARM',
    topic: 'Registers and Thumb instructions',
    minutes: 13,
    description:
      'A sensor reads 42 counts and has an offset of 7. Follow those numbers into a C function, watch the processor subtract them and find the result before it prints.',
    concept:
      'A register is a small storage location inside the processor. A calling convention is an agreement about how functions pass values. For this two-integer call on the Cortex-M3, the first argument arrives in R0 and the second in R1. The result comes back in R0.',
    before: c`int corrected(int raw, int trim) {
    return raw - trim;
}`,
    body: c`    int level = corrected(42, 7);
    serialPrintInt(level);
    serialPrint("\n");`,
    expected: '35\n',
    walkthrough: [
      [
        'int corrected',
        'The function receives raw and trim as integers. It runs only when main calls it.',
      ],
      [
        'return raw',
        'In this build, subs r0, r0, r1 subtracts R1 from R0 and writes the answer to R0. Read the destination first.',
      ],
      [
        'int level',
        'Set a breakpoint on this line by clicking its line number in main.c. A breakpoint pauses execution so you can inspect the next instruction.',
      ],
      [
        'serialPrintInt',
        'By this point the result has returned to main. The print function sends its decimal digits to Serial monitor.',
      ],
    ],
    steps: [
      'In the starter, click line number 9 beside corrected(42, 7) in main.c. Choose Run. When Breakpoint appears, open Registers if needed. Click HEX to show decimal values. Find 42 in R0 and 7 in R1.',
      'The instruction beside the address is next to run. At bl, choose Step once. This call jumps into corrected and saves the return address in LR, the link register.',
      'Use Step until the next instruction is subs r0, r0, r1. The str and ldr instructions save and reload values in memory. Predict R0 and step once to see 35.',
      'Step until bx lr appears. Step once more to return to main. Remove the breakpoint by clicking line number 9 again. Choose Resume, then Serial monitor.',
    ],
    challenge:
      'A new sensor reads 58 with an offset of 12. Change both arguments to corrected. Keep the subtraction and print the corrected value.',
    hint: 'Pass the reading first and the offset second. If you repeat the trace, look for 58 in R0 and 12 in R1 at the call.',
    edits: [['corrected(42, 7)', 'corrected(58, 12)']],
    goal: '46\n',
    question: 'Just after the subtraction in the starter, where is the value 35?',
    choices: ['R0', 'R1', 'LR'],
    answer: 0,
    explanation:
      'R0 receives the subtraction result and carries it back to main. LR tells the processor where to resume. Other compiler settings can change the instruction sequence.',
  }),
]
