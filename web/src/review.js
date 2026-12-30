// Original STM32 questions, paired with relevant chapters from C, byte by byte.
// These work offline. Only the optional reading links need internet access.
export const site = 'https://umid0vic.github.io/c-lang/'
const entries = {
  hello: [
    2,
    'hello-world',
    'What happens between clicking Run and seeing your greeting?',
    'The compiler turns C into ARM instructions. The linker combines them with startup code and board helpers. The simulated CPU starts at reset, reaches main and sends the greeting through USART1.',
  ],
  lines: [
    21,
    'characters-and-strings-ii',
    'How many characters does the escape sequence \\n send?',
    'One newline character. The two characters you type inside a C string describe one output byte on this target. Two backslashes in a row describe a literal backslash.',
  ],
  variable: [
    3,
    'variables-and-statements',
    'Does declaring int code inside main automatically give it the value zero?',
    'No. Initialize an ordinary local variable before reading it. For example, int code = 0; starts a count at zero. An uninitialized local can give undefined behavior when read.',
  ],
  assignment: [
    3,
    'variables-and-statements',
    'If n is 4, what does n = n + n; store?',
    'Both reads on the right use 4. The sum is 8, then the assignment replaces the old value. Use == for a comparison.',
  ],
  math: [
    3,
    'variables-and-statements',
    'A frame has a two-byte header and three four-byte readings. What does 2 + 3 * 4 give?',
    '14 bytes. Multiplication happens before addition. Parentheses make the intended grouping visible to the next reader.',
  ],
  division: [
    3,
    'variables-and-statements',
    'How do you split 2507 milliseconds into seconds and leftover milliseconds using integers?',
    '2507 / 1000 gives 2 and 2507 % 1000 gives 507. For a nonnegative reading, the remainder is always less than 1000.',
  ],
  if: [
    3,
    'variables-and-statements',
    'An alarm should include 30 °C. Which test keeps that boundary?',
    'Use temperature >= 30. Test one value below, the exact threshold and one above. These checks distinguish > from >=.',
  ],
  logic: [
    3,
    'variables-and-statements',
    'Why is count != 0 && total / count > 4 safe when count is zero?',
    'C evaluates the left side first. A false left side already makes && false, so C skips the division. A single & combines bits and does not provide this protection.',
  ],
  while: [
    3,
    'variables-and-statements',
    'Can a while loop run its body zero times?',
    'Yes. The condition is checked first. If remaining starts at zero, while (remaining > 0) skips the body. Ensure that each pass makes progress toward stopping.',
  ],
  for: [
    13,
    'scope',
    'Can you use i after for (int i = 0; i < 4; ++i) finishes?',
    'That i is visible only in the loop. Declare a separate total before the loop when you need the result after it finishes.',
  ],
  function: [
    4,
    'functions',
    'An interrupt count goes into a function as an int. Can assigning to that parameter clear the original count?',
    'The function gets a copy of the number. Return a new value for the caller to assign, or pass an address so the function can access the original object.',
  ],
  array: [
    6,
    'arrays',
    'How do you count elements of uint16_t samples[8] without repeating 8?',
    'Where samples is the array itself, sizeof samples / sizeof samples[0] gives 16 / 2 = 8. Inside a function with an array parameter, the parameter is a pointer. Pass the count alongside it.',
  ],
  string: [
    7,
    'strings',
    'How many bytes does char label[] = "ADC"; occupy?',
    'Four. The characters A, D and C occupy three bytes. The last byte contains zero, written \\0, so a string reader knows when to stop. A UART buffer counted in bytes may have no terminator.',
  ],
  struct: [
    8,
    'structs',
    'If a structure contains one byte and a 32-bit integer, is its size always five bytes?',
    'No. Alignment can insert unused padding. Use sizeof for storage. For an SPI packet, deliberately write each field to the specified byte positions.',
  ],
  pointer: [
    5,
    'pointers',
    'If p points at a counter, what changes when you write *p = 6;?',
    'The counter becomes 6. The pointer still holds the same address. C copies the address when a function receives p, so both copies can reach the same counter. Only dereference valid addresses.',
  ],
  width: [
    37,
    'fixed-width-integer-types',
    'Can uint8_t hold a 12-bit ADC reading?',
    'It holds 0 through 255. A 12-bit ADC produces 0 through 4095. Use uint16_t for the full reading. Use a wider intermediate when scaling readings to avoid overflow.',
  ],
  bits: [
    24,
    'bitwise-operations',
    'How can you clear bit 3 and preserve every other flag?',
    'For an unsigned software word use flags &= ~(1u << 3). The inverted mask has a zero at bit 3 and ones elsewhere. For hardware registers, check the device reference manual before modifying bits.',
  ],
  sensor: [
    15,
    'types-iii-conversions',
    'Why multiply a 12-bit reading by 3300 before dividing by 4095?',
    'Dividing first discards the fractional part for most codes. Use ((uint32_t)raw * 3300u + 2047u) / 4095u for rounded millivolts on a 3.3 V reference.',
  ],
  led: [
    16,
    'types-iv-qualifiers-and-specifiers',
    'Why do STM32 register definitions use volatile?',
    'Hardware can change a register between reads. Volatile tells the compiler to perform those accesses as specified. It provides no guarantee that a read, change and write happen as one indivisible operation.',
  ],
  bridge: [
    10,
    'typedef-making-new-types',
    'What does the name GPIO_InitTypeDef stand for in HAL?',
    'It is a typedef name for a structure type. Create a variable of that type, set its fields and pass its address to HAL_GPIO_Init. The typedef itself allocates no GPIO configuration object.',
  ],
  scope: [
    16,
    'types-iv-qualifiers-and-specifiers',
    'Can a variable keep its value after a function finishes, yet remain hidden inside that function?',
    'Yes. A block-scope static variable exists for the whole program but its name is visible only in its block. Resetting the microcontroller runs startup initialization again.',
  ],
  define: [
    19,
    'the-c-preprocessor',
    'Why put parentheses around a macro expression such as (2u + 3u)?',
    'The preprocessor substitutes tokens before C operators are evaluated. Without parentheses, multiplying the macro by 4 can turn into 2u + 3u * 4, which gives 14 instead of 20.',
  ],
  enum: [
    22,
    'enumerated-types-enum',
    'What is the benefit of naming the LED controller states?',
    'An enum gives integer constants readable names such as IDLE, ACTIVE and FAULT. A switch can describe the behavior of each state. Validate external numbers before interpreting them as states.',
  ],
  boundaries: [
    46,
    'unit-tests',
    'An ADC alarm starts at code 2048. Which three readings isolate an off-by-one error?',
    'Try 2047, 2048 and 2049. Write the expected answers independently as off, on and on. Calling the function under test to calculate the expected answers could hide its mistake.',
  ],
  queue: [
    49,
    'queues',
    'How do you tell a completely full ring buffer from an empty one?',
    'Here, equal positions mean empty. The queue is full when advancing the write position would catch the read position. This reserves one slot. Another design tracks a count so every slot can be used.',
  ],
  registers: [
    57,
    'calling-conventions',
    'Where would you first look for two int arguments at an ARM function call?',
    'For ordinary 32-bit integer arguments under the Arm calling convention, inspect R0 and R1 at the call instruction. R0 usually holds the integer result on return. Optimizations can remove the call entirely.',
  ],
}
export function reviewFor(id) {
  const [chapter, path, question, answer] = entries[id.slice(2)]
  return { chapter, url: site + path + '.html', question, answer }
}
