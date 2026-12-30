import React, { useState } from 'react'
import { ArrowRight, ChevronLeft, ChevronRight, RotateCcw, Blocks } from 'lucide-react'
import './trace.css'

// These diagrams describe checkpoints in the starter, independent of the board.
// Lines are one-based, inclusive, and refer to lesson.source, never the editor.
function step(lines, values, active, note, output = '', diagram) {
  return {
    lines: Array.isArray(lines) ? lines : [lines, lines],
    values,
    active,
    note,
    output,
    diagram,
  }
}

function countdown() {
  const steps = [
    step(
      5,
      { left: 3, 'left > 0': null },
      'left',
      'Start with three numbers to print. The loop will check left before each pass.',
    ),
  ]
  let printed = ''
  for (let left = 3; left > 0; --left) {
    printed += left + '\n'
    steps.push(
      step(
        [6, 8],
        { left, 'left > 0': 'true' },
        'left > 0',
        `${left} is positive. Enter the loop and send ${left} followed by a line break.`,
        printed,
      ),
      step(
        9,
        { left: left - 1, 'left > 0': null },
        'left',
        `Subtract one. The next test will read ${left - 1}.`,
        printed,
      ),
    )
  }
  return [
    ...steps,
    step(
      6,
      { left: 0, 'left > 0': 'false' },
      'left > 0',
      'Zero fails the test. Skip the loop body, including both print calls.',
      printed,
    ),
    step(
      11,
      { left: 0, 'left > 0': 'false' },
      'left',
      'The next statement is outside the loop. It sends Go! once.',
      printed + 'Go!\n',
    ),
  ]
}

function sequence() {
  const steps = [
    step(
      5,
      { n: null, total: 0 },
      'total',
      'The total starts at zero outside the loop. It stays available after the loop ends.',
    ),
  ]
  let total = 0
  for (let n = 1; n <= 4; n++) {
    const before = total
    total += n
    steps.push(
      step(
        [6, 7],
        { n, total },
        'total',
        `Pass ${n} adds ${n} to ${before}, giving ${total}. The update then increases n to ${n + 1}.`,
      ),
    )
  }
  return [
    ...steps,
    step(
      6,
      { n: 5, total },
      'n',
      'The counter reaches 5. The test 5 <= 4 is false, so there is no fifth addition.',
    ),
    step(
      [9, 10],
      { n: null, total },
      'total',
      'The loop variable n is out of scope. The final total is ready to print.',
      total + '\n',
    ),
  ]
}

const readings = [19, 21, 20, 24]
function average() {
  const steps = [
    step(
      [5, 6],
      { i: null, sum: 0, average: null },
      'sum',
      'Each int occupies four consecutive bytes on this board. Index 0 holds the first reading.',
    ),
  ]
  let sum = 0
  readings.forEach((value, i) => {
    const previous = sum
    sum += value
    steps.push(
      step(
        [7, 8],
        { i, sum, average: null },
        'sum',
        `Read ${value} at index ${i}. Add it to ${previous} for a running sum of ${sum}.`,
      ),
    )
  })
  const average = sum / readings.length
  return [
    ...steps,
    step(
      7,
      { i: 4, sum, average: null },
      'i',
      'The test 4 < 4 fails. The loop ends here because reading index 4 would go past the last element.',
    ),
    step(
      10,
      { i: null, sum, average },
      'average',
      'Divide the sum by the number of readings. The average of the four readings is 21.',
    ),
    step(
      [11, 12],
      { i: null, sum, average },
      'average',
      'Send the digits, a space, the unit C and a newline.',
      average + ' C\n',
    ),
  ]
}

function word() {
  const steps = [
    step(
      5,
      {},
      null,
      'The array holds four letters and a final zero byte. The numbers under the letters are their ASCII values.',
      '',
      { text: 'lamp', index: 4 },
    ),
    step(
      6,
      {},
      null,
      'Write a capital L into byte 0. Its ASCII value changes from 108 to 76. The other four bytes stay the same.',
      '',
      { text: 'Lamp', index: 0 },
    ),
  ]
  const text = 'Lamp'
  for (let index = 0; index < text.length; index++) {
    steps.push(
      step(
        7,
        {},
        null,
        `The print call reads byte ${index} and sends the letter ${text[index]}.`,
        text.slice(0, index + 1),
        { text, index },
      ),
    )
  }
  return [
    ...steps,
    step(
      7,
      {},
      null,
      'The zero byte marks the end of the string. The print call stops before sending it.',
      text,
      { text, index: 4 },
    ),
    step(
      8,
      {},
      null,
      'This separate call sends the newline. The word in memory stays unchanged.',
      text + '\n',
      { text, index: null },
    ),
  ]
}

const traces = {
  'c-assignment': [
    step(
      5,
      { count: 3, 'count + 2': null },
      'count',
      'Give count the initial value 3. The second box will show the calculation.',
    ),
    step(
      [6, 7],
      { count: 3, 'count + 2': null },
      'count',
      'The first print reads 3. Reading the variable leaves it unchanged.',
      '3\n',
    ),
    step(
      9,
      { count: 3, 'count + 2': 5 },
      'count + 2',
      'First evaluate the right side. The old value 3 plus 2 gives 5.',
      '3\n',
    ),
    step(
      9,
      { count: 5, 'count + 2': null },
      'count',
      'Write the result back to count. The same variable now holds 5.',
      '3\n',
    ),
    step(
      [10, 11],
      { count: 5, 'count + 2': null },
      'count',
      'The next print reads 5. The first line is already in the serial output.',
      '3\n5\n',
    ),
  ],
  'c-while': countdown(),
  'c-for': sequence(),
  'c-function': [
    step(
      9,
      { minutes: null, result: null, time: null },
      null,
      'Pause the assignment in main while the call to to_seconds runs. Its argument is 2.',
    ),
    step(
      3,
      { minutes: 2, result: null, time: null },
      'minutes',
      'The parameter minutes receives a copy of 2. This name is local to the function.',
    ),
    step(
      4,
      { minutes: 2, result: 120, time: null },
      'result',
      'Multiply 2 by 60. The return statement sends 120 to the caller.',
    ),
    step(
      9,
      { minutes: null, result: null, time: 120 },
      'time',
      'Back in main, store the returned number in time. The parameter has gone out of scope.',
    ),
    step(
      [10, 11],
      { minutes: null, result: null, time: 120 },
      'time',
      'Print time followed by the unit for seconds.',
      '120 s\n',
    ),
  ],
  'c-array': average(),
  'c-string': word(),
  'c-struct': [
    step(
      [3, 6],
      { temperature: null, humidity: null },
      null,
      'Define the shape of a Reading. Each member is a four-byte int on this board.',
    ),
    step(
      10,
      { temperature: 21, humidity: 53 },
      'temperature',
      'Create room. The first number initializes temperature and the second initializes humidity.',
    ),
    step(
      11,
      { temperature: 21, humidity: 53 },
      'temperature',
      'The dot selects one member of room. The print call reads the temperature, leaving humidity untouched.',
      '21',
    ),
    step(
      12,
      { temperature: 21, humidity: 53 },
      null,
      'The last call adds a space, C and a line break. Both members keep their values.',
      '21 C\n',
    ),
  ],
  'c-pointer': [
    step(
      9,
      { p: null, count: 7 },
      'count',
      'Imagine count at address 0x20000020 in SRAM. Its actual address can vary between builds.',
    ),
    step(
      10,
      { p: null, count: 7 },
      'count',
      'The & operator takes the address of count. The call passes that address to add_one.',
    ),
    step(
      3,
      { p: '0x20000020', count: 7 },
      'p',
      'Parameter p receives the address. Following the arrow leads to the same count in main.',
    ),
    step(
      4,
      { p: '0x20000020', count: 7 },
      'p',
      'On the right, *p reads 7 through the pointer. Adding 1 gives 8.',
    ),
    step(
      4,
      { p: '0x20000020', count: 8 },
      'count',
      'On the left, *p selects where to write 8. The address in p stays the same.',
    ),
    step(
      [11, 12],
      { p: null, count: 8 },
      'count',
      'The function returns and p goes out of scope. The updated count is still 8 in main.',
      '8\n',
    ),
  ],
  'c-width': [
    step(
      5,
      { count: 255, 'count + 1': null },
      'count',
      'All eight bits are set. Together they represent 255, the largest value a uint8_t can hold.',
    ),
    step(
      [6, 7],
      { count: 255, 'count + 1': null },
      'count',
      'Send the stored value in decimal. The diagram shows the same value in binary.',
      '255\n',
    ),
    step(
      9,
      { count: 255, 'count + 1': 256 },
      'count + 1',
      'C promotes count to int for the addition. The result 256 needs a ninth bit, shown at the left.',
      '255\n',
      { label: 'count + 1', value: 256 },
    ),
    step(
      9,
      { count: 0, 'count + 1': null },
      'count',
      'Storing 256 in uint8_t discards the ninth bit. The eight remaining bits are all zero.',
      '255\n',
    ),
    step(
      [10, 11],
      { count: 0, 'count + 1': null },
      'count',
      'Print the value after conversion. A wider unsigned type could have kept 256.',
      '255\n0\n',
    ),
  ],
  'c-bits': [
    step(
      5,
      { lamp: 1, fan: null, flags: null },
      'lamp',
      'A shift by zero leaves 1 in bit 0, the rightmost position. The diagram shows the low eight bits of a 32-bit unsigned value.',
    ),
    step(
      6,
      { lamp: 1, fan: 4, flags: null },
      'fan',
      'Shift the 1 left two places. Bit 2 has a value of 4.',
    ),
    step(
      7,
      { lamp: 1, fan: 4, flags: 5 },
      'flags',
      'Bitwise OR keeps every bit set in either input. Bits 2 and 0 together give 4 + 1 = 5.',
    ),
    step(
      [9, 10],
      { lamp: 1, fan: 4, flags: 5 },
      'flags',
      'The first line reports the combined flags in decimal.',
      '5\n',
    ),
    step(
      11,
      { lamp: 1, fan: 4, flags: 5 },
      'fan',
      'Bitwise AND keeps only shared bits. The fan test returns 4, a nonzero value, so the condition succeeds.',
      '5\n',
      { label: 'flags & fan', value: 4 },
    ),
    step(
      12,
      { lamp: 1, fan: 4, flags: 5 },
      'flags',
      'The message confirms that the fan bit is set. Testing the bit leaves flags unchanged.',
      '5\nFan on\n',
    ),
  ],
}

function Cell({ name, value, active, detail }) {
  return (
    <div className="traceCell" data-active={active}>
      <span>{name}</span>
      <strong>{value ?? '—'}</strong>
      {detail != null && <span>{detail}</span>}
    </div>
  )
}

function Cells({ id, frame }) {
  const { values, active, diagram } = frame
  if (id === 'c-pointer') {
    return (
      <div className="traceCells tracePointer">
        <Cell name="p" value={values.p} active={active === 'p'} detail="int *" />
        <ArrowRight
          size={19}
          aria-hidden="true"
          style={{ visibility: values.p ? 'visible' : 'hidden' }}
        />
        <Cell name="count" value={values.count} active={active === 'count'} detail="0x20000020" />
      </div>
    )
  }
  if (id === 'c-string') {
    return (
      <div className="traceCells traceVector" aria-label="Bytes of word">
        {[...diagram.text, '\\0'].map((letter, i) => (
          <Cell
            key={i}
            name={'[' + i + ']'}
            value={letter}
            active={diagram.index === i}
            detail={i === 4 ? 0 : letter.charCodeAt(0)}
          />
        ))}
      </div>
    )
  }
  const bitName = id === 'c-width' ? 'count' : active
  const bitValue = diagram?.value ?? values[bitName]
  const bitCount = bitValue > 255 ? 9 : 8
  return (
    <>
      {id === 'c-array' && (
        <div className="traceCells traceVector" aria-label="Elements and byte offsets of readings">
          {readings.map((value, i) => (
            <Cell
              key={i}
              name={'[' + i + ']'}
              value={value}
              active={values.i === i}
              detail={'+' + i * 4 + ' B'}
            />
          ))}
        </div>
      )}
      <div className="traceCells">
        {Object.entries(values).map(([name, value], i) => (
          <Cell
            key={name}
            name={name}
            value={value}
            active={active === name}
            detail={id === 'c-struct' ? 'offset +' + i * 4 + ' B' : undefined}
          />
        ))}
      </div>
      {(id === 'c-width' || id === 'c-bits') && (
        <div className="traceBits" style={{ '--bit-count': bitCount }}>
          <span>{diagram?.label ?? bitName}</span>
          {bitValue
            .toString(2)
            .padStart(bitCount, '0')
            .split('')
            .map((bit, i) => (
              <div key={i} data-set={bit === '1'} title={'Bit ' + (bitCount - i - 1)}>
                {bit}
              </div>
            ))}
        </div>
      )}
    </>
  )
}

function Walkthrough({ lesson, steps }) {
  const [index, setIndex] = useState(0)
  const frame = steps[index]
  const [first, last] = frame.lines
  const code = lesson.source
    .split('\n')
    .slice(first - 1, last)
    .map((line) => line.trim())
    .join(' ')
  return (
    <section className="memoryTrace" aria-label="Starter walkthrough" data-step={index + 1}>
      <div className="traceHeading">
        <Blocks size={17} aria-hidden="true" />
        <strong>Starter walkthrough</strong>
        <span className="traceStep">
          Step {index + 1} of {steps.length}
        </span>
      </div>
      <div className="traceIntro">
        This illustration follows the original code. Run your edits to see their effects.
      </div>
      <div className="traceCard">
        <div className="traceFrame" aria-live="polite" aria-atomic="true">
          <div className="traceCode">
            <span>{first === last ? first : first + '–' + last}</span>
            <code>{code}</code>
          </div>
          <div className="tracePicture">
            <Cells id={lesson.id} frame={frame} />
          </div>
          <div className="traceCaption">{frame.note}</div>
          <div className="traceResult">
            <span>Example output</span>
            <code className="traceOutput">
              {frame.output
                ? frame.output.split('\n').map((line, i, lines) => (
                    <React.Fragment key={i}>
                      {line}
                      {i < lines.length - 1 && <span title="Newline">↵ </span>}
                    </React.Fragment>
                  ))
                : '—'}
            </code>
          </div>
        </div>
        <div className="traceControls">
          <button
            type="button"
            className="traceRestart"
            disabled={index === 0}
            onClick={() => setIndex(0)}
          >
            <RotateCcw size={14} />
            Restart
          </button>
          <button
            type="button"
            className="traceBack"
            disabled={index === 0}
            onClick={() => setIndex(index - 1)}
          >
            <ChevronLeft size={15} />
            Back
          </button>
          <button
            type="button"
            className="traceNext"
            disabled={index === steps.length - 1}
            onClick={() => setIndex(index + 1)}
          >
            Next
            <ChevronRight size={15} />
          </button>
        </div>
      </div>
    </section>
  )
}

export default function MemoryTrace({ lesson }) {
  const steps = traces[lesson?.id]
  return Array.isArray(steps) ? <Walkthrough key={lesson.id} lesson={lesson} steps={steps} /> : null
}
