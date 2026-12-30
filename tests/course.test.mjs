import assert from 'node:assert/strict'
import { test, before } from 'node:test'
import { cLessons } from '../web/src/cLessons.js'
import { debugLabs } from '../web/src/debugLabs.js'
import { reviewFor } from '../web/src/review.js'
import { testRuntime } from './runtime.mjs'

let machine
before(async () => { ({ machine } = await testRuntime()) })
const byId = Object.fromEntries(cLessons.map(lesson => [lesson.id, lesson]))
const defaults = { none: 0, pot: 2048, light: 1310 }
async function execute(source, adc = 0, adc3 = 0) {
  const board = await machine(source)
  try {
    assert.equal(board.warnings, '')
    const frame = board.tick(100, { adc, adc3 })
    assert.equal(frame.error, '')
    assert.equal(frame.stopped, true, 'A complete lesson returns from main.')
    return frame
  } finally { board.close() }
}

test('C course lesson guides', () => {
  assert.equal(cLessons[0].id, 'c-hello')
  assert.deepEqual(cLessons.slice(20, 26).map(lesson => lesson.id),
    ['c-scope', 'c-define', 'c-enum', 'c-boundaries', 'c-queue', 'c-registers'])
  assert.equal(Object.keys(byId).length, cLessons.length)
  for (const lesson of cLessons) {
    assert.match(lesson.id, /^c-/)
    for (const key of ['title', 'description', 'concept', 'topic', 'challenge', 'hint',
      'question', 'explanation', 'source', 'solution']) assert.ok(lesson[key].trim(), `${lesson.id}: ${key}`)
    assert.ok(lesson.steps.length > 0 && lesson.minutes > 0)
    assert.equal(new Set(lesson.choices).size, 3)
    assert.ok(lesson.answer >= 0 && lesson.answer < 3)
    assert.notEqual(lesson.goal, lesson.expected)
    assert.ok(lesson.walkthrough.length >= 3)
    let previous = 0
    const lines = lesson.source.split('\n')
    for (const step of lesson.walkthrough) {
      assert.ok(step.text.trim() && step.line > previous && lines[step.line - 1].trim())
      previous = step.line
    }
  }
})
for (const lesson of cLessons) {
  test(`${lesson.id}: starter and solution`, async () => {
    for (const [program, expected] of [['source', 'expected'], ['solution', 'goal']]) {
      const frame = await execute(lesson[program], defaults[lesson.sensor])
      assert.equal(frame.serial, lesson[expected])
      assert.ok(frame.serial.endsWith('\n'))
    }
  })
}

test('C course knob units and LED threshold', async () => {
  for (const [adc, percent, mv] of [[0, 0, 0], [1024, 25, 825], [4095, 100, 3300]]) {
    assert.equal((await execute(byId['c-sensor'].source, adc)).serial, `${percent}%\n`)
    assert.equal((await execute(byId['c-sensor'].solution, adc)).serial, `${mv} mV\n`)
  }
  for (const program of ['source', 'solution']) for (const adc of [2047, 2048]) {
    const frame = await execute(byId['c-led'][program], adc)
    const on = program === 'source' ? adc < 2048 : adc >= 2048
    assert.equal(frame.pins.PB0, Number(on))
    assert.equal(frame.serial, on ? 'Lamp on\n' : 'Lamp off\n')
  }
})

test('C course logic, configuration, state and queue wraparound', async () => {
  for (const [value, level] of [['LOW', 0], ['HIGH', 1]]) {
    const frame = await execute(byId['c-bridge'].source.replace('PB0, HIGH', 'PB0, ' + value))
    assert.equal(frame.pins.PB0, level)
    assert.equal(frame.serial, `Level ${level}\n`)
  }
  const previous = byId['c-scope'].solution.replace('report(21);', 'report(21);\n    report(21);')
  for (let index = 0; index < 2; index++) assert.equal((await execute(previous)).serial, '20\n3\n-2\n0\n')
  const starter = byId['c-define'].source
  const verbose = starter.replace('SHOW_RAW 0', 'SHOW_RAW 1')
  for (const [adc, text] of [[2999, 'Normal\n'], [3000, 'Warning\n'], [4095, 'Warning\n']]) {
    assert.equal((await execute(starter, adc)).serial, text)
    assert.equal((await execute(verbose, adc)).serial, `Raw ${adc}\n${text}`)
  }
  const queue = byId['c-queue'].solution.replace('while (sendOne())', `sendOne();
    enqueue('1');
    sendOne();
    enqueue('2');
    sendOne();
    enqueue('3');
    while (sendOne())`)
  assert.equal((await execute(queue)).serial, 'POWER123\n')
})
const transcripts = {
  "c-scope": [
    "0\n",
    "3\n"
  ],
  "c-define": [
    "9\n",
    "12\n"
  ],
  "c-enum": [
    "Green\nRed\n",
    "Green\n"
  ],
  "c-boundaries": [
    "-1 invalid\n0 valid\n4095 valid\n4096 valid\n",
    "-1 invalid\n0 valid\n4095 valid\n4096 invalid\n"
  ],
  "c-queue": [
    "AMR\n",
    "ARM\n"
  ],
  "c-registers": [
    "-8\n",
    "8\n"
  ],
  "c-hello": [
    "Tap Start to begin\n",
    "Tap \"Start\" to begin\n"
  ],
  "c-lines": [
    "1 Load\n3 Run\n",
    "1 Load\n2 Check\n3 Run\n"
  ],
  "c-variable": [
    "A 4 B 4\n",
    "A 3 B 4\n"
  ],
  "c-assignment": [
    "2 packets\n",
    "10 packets\n"
  ],
  "c-math": [
    "22 ms\n",
    "30 ms\n"
  ],
  "c-division": [
    "0%\n",
    "87%\n"
  ],
  "c-if": [
    "Open\n",
    "Locked\n"
  ],
  "c-logic": [
    "Start\n",
    "Idle\n"
  ],
  "c-while": [
    "2 frames\n",
    "3 frames\n"
  ],
  "c-for": [
    "0 settings\n",
    "16 settings\n"
  ],
  "c-function": [
    "-8 counts\n",
    "8 counts\n"
  ],
  "c-array": [
    "12 readings\n",
    "3 readings\n"
  ],
  "c-string": [
    "RESE\n",
    "RESET\n"
  ],
  "c-struct": [
    "CH2 = 19\n",
    "CH2 = 12\n"
  ],
  "c-pointer": [
    "47\n50\n",
    "47\n47\n"
  ],
  "c-width": [
    "251 steps\n",
    "-5 steps\n"
  ],
  "c-bits": [
    "4\n",
    "9\n"
  ],
  "c-sensor": [
    "0 bars\n",
    "5 bars\n"
  ],
  "c-led": [
    "PB0 = 0\n",
    "PB0 = 1\n"
  ],
  "c-bridge": [
    "PB0 1\nPC13 1\n",
    "PB0 1\nPC13 0\n"
  ]
}

test('One debug repair and flashcard per lesson', () => {
  assert.deepEqual(Object.keys(debugLabs).sort(), Object.keys(byId).sort())
  assert.deepEqual(Object.keys(debugLabs).sort(), Object.keys(transcripts).sort())
  const cards = cLessons.map(lesson => reviewFor(lesson.id))
  assert.equal(new Set(cards.map(card => card.question)).size, cLessons.length)
  for (const card of cards) {
    assert.ok(card.answer.trim())
    assert.ok(card.chapter >= 1 && card.chapter <= 69)
    assert.match(card.url, /^https:\/\/umid0vic\.github\.io\/c-lang\/[a-z0-9-]+\.html$/)
  }
  for (const [name, lab] of Object.entries(debugLabs)) {
    for (const key of ['prompt', 'hint', 'explanation', 'source', 'solution', 'goal']) assert.ok(lab[key].trim(), `${name}: ${key}`)
    for (const key of ['source', 'solution']) {
      assert.ok(lab[key].includes('#include "lab.h"'))
      assert.equal(lab[key].split('int main(void)').length, 2)
    }
    const before = lab.source.split('\n')
    const after = lab.solution.split('\n')
    while (before.length && after.length && before[0] === after[0]) { before.shift(); after.shift() }
    while (before.length && after.length && before.at(-1) === after.at(-1)) { before.pop(); after.pop() }
    assert.equal(Math.max(before.length, after.length), 1)
  }
})
for (const [name, [fault, goal]] of Object.entries(transcripts)) {
  test(`${name}: debug fault and repair`, async () => {
    const lab = debugLabs[name]
    assert.notEqual(fault, goal)
    assert.equal(lab.goal, goal)
    for (const [key, expected] of [['source', fault], ['solution', goal]]) {
      assert.equal((await execute(lab[key], defaults[byId[name].sensor])).serial, expected)
    }
  })
}

test('Debug repairs work with changed inputs', async () => {
  const knob = debugLabs['c-sensor'].solution
  for (const [code, bars] of [[0, 0], [2048, 5], [4095, 10]]) {
    assert.equal((await execute(knob, code, 4095 - code)).serial, `${bars} bars\n`)
  }
  for (const [code, level] of [[2047, 1], [2048, 0]]) {
    const frame = await execute(debugLabs['c-led'].solution, code)
    assert.equal(frame.pins.PB0, level)
    assert.equal(frame.serial, `PB0 = ${level}\n`)
  }
  for (const [key, green] of [['source', 1], ['solution', 0]]) {
    const frame = await execute(debugLabs['c-bridge'][key])
    assert.deepEqual([frame.pins.PB0, frame.pins.PC13], [1, green])
  }
  for (const [name, original, replacement, expected] of [
    ['c-array', '17, 26, 31', '9, 2, 1, 0', '4 readings\n'],
    ['c-pointer', 'int raw = 50;', 'int raw = 2;', '-1\n-1\n'],
    ['c-if', 'received = 348', 'received = 347', 'Open\n'],
    ['c-logic', 'armed = 0', 'armed = 1', 'Start\n'],
    ['c-while', 'bytes = 12', 'bytes = 11', '2 frames\n'],
    ['c-bits', 'switches = 13u', 'switches = 3u', '3\n'],
  ]) {
    const source = debugLabs[name].solution
    assert.ok(source.includes(original))
    assert.equal((await execute(source.replace(original, replacement))).serial, expected)
  }
})
