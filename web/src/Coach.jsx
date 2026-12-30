import React, { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronRight,
  CircleCheck,
  CircleHelp,
  CodeXml,
  Cpu,
  Lightbulb,
  Play,
  RotateCcw,
  X,
} from 'lucide-react'
import MemoryTrace from './MemoryTrace'
import { Recall } from './Review.jsx'
import { lessons } from './lessons.js'
import { cLessons } from './cLessons.js'

export function explainError(diagnostic) {
  const match = diagnostic?.match(/main.c:(\d+):\d+: (?:fatal )?error: (.*)/)
  if (!match) return 'Read the first error in Serial monitor. Fix one issue at a time and run again.'
  const [, line, error] = match
  const hint = [
    [
      /expected ';'/,
      'A statement may be missing its ending semicolon. Check this line and the one above it.',
    ],
    [/expected '}'/, 'Pair every opening brace { with a closing brace }. Check the end of each block.'],
    [/expected '\)'/, 'A closing parenthesis ) is missing. Count the opening and closing parentheses.'],
    [
      /undeclared function|implicit declaration/,
      'Check the function name and capitalization. Keep the #include line at the top.',
    ],
    [
      /undeclared identifier/,
      'C needs a declaration before it can use a variable. Check spelling and capital letters. Text needs double quotes.',
    ],
    [
      /redefinition/,
      'This name has already been declared. To change its value, leave off the type in the second statement.',
    ],
    [
      /expected expression/,
      'Look for a missing value after an operator or an unfinished string. Check the quotes.',
    ],
    [
      /incompatible|conversion/,
      'Check the type of the value. C treats a number, a character and a string differently.',
    ],
    [
      /too few|too many/,
      'Count the values between the parentheses of this function call. Compare with the example.',
    ],
  ].find(([re]) => re.test(error))?.[1]
  return 'Line ' + line + ' · ' + (hint || error + '. Compare this line with the original example.')
}

function Compare({ goal, actual }) {
  const a = actual.split('\n'),
    b = goal.split('\n')
  let pos = 0
  while (pos < b.length && a[pos] === b[pos]) ++pos
  const show = (value) =>
    value === undefined ? '(no line)' : value === '' ? '(empty line)' : JSON.stringify(value)
  return (
    <>
      <b>Check output line {pos + 1}</b>
      <p>
        Expected <code>{show(b[pos])}</code>
        <br />
        Received <code>{show(a[pos])}</code>
      </p>
      {actual.trim() === goal.trim() && (
        <p>
          Check spaces and the final newline <code>\n</code>.
        </p>
      )}
    </>
  )
}

export default function Coach({
  lesson: l,
  lab,
  debugging,
  switchDebug,
  board,
  source,
  onLine,
  onRun,
  select,
  finish,
  done,
  onBoard,
  onLesson,
  onRestore,
}) {
  const [tab, changeTab] = useState(debugging ? 3 : 0)
  const exercise = debugging ? lab : l
  function setTab(i) {
    if ((i === 3) !== debugging) {
      setChecked(false)
      setChecking(false)
      setAnswer(false)
      switchDebug(i === 3)
    }
    changeTab(i)
  }
  const [row, setRow] = useState(-1)
  const [choice, setChoice] = useState(null)
  const [checked, setChecked] = useState(false)
  const [checking, setChecking] = useState(false)
  const [passed, setPassed] = useState(done.includes(l.id + '-practice'))
  const [quiz, setQuiz] = useState(done.includes(l.id + '-quiz'))
  const [answer, setAnswer] = useState(false)
  const scroll = useRef()
  const idx = cLessons.indexOf(l)
  const next = cLessons[idx + 1]
  const output = board.logs.map((r) => r.text + (r.complete ? '\n' : '')).join('')
  const ready = board.phase === 'Finished'
  const solved = ready && output === exercise.goal
  const running = ['Running', 'Building'].includes(board.phase)
  const error = board.phase === 'Error'
  useEffect(() => {
    if (passed && quiz) finish(l.id)
  }, [passed, quiz])
  useEffect(() => {
    if (checking && (ready || error || board.phase === 'Paused')) {
      setChecking(false)
      if (solved && debugging) finish(l.id + '-debug')
      else if (solved) {
        setPassed(true)
        finish(l.id + '-practice')
      }
    }
  }, [checking, board.phase, solved])
  useEffect(() => {
    setChecked(false)
    setChecking(false)
    setRow(-1)
    onLine(0)
  }, [source])
  useEffect(() => {
    scroll.current.scrollTop = 0
    setRow(-1)
    onLine(0)
  }, [tab])
  function test() {
    setChecked(true)
    setChecking(true)
    onRun(true)
  }
  return (
    <section className="coach" aria-label="C lesson">
      <div className="coachHead">
        <button onClick={onLesson}>
          <BookOpen size={16} /> C basics <ChevronRight size={14} /> {idx + 1} of {cLessons.length}
        </button>
        <button className="compact" onClick={onBoard}>
          <Cpu size={15} /> Circuit
        </button>
      </div>
      <div className="coachTabs" role="group" aria-label="Lesson sections">
        {['Learn', 'Practice', 'Quiz', ...(lab ? ['Debug'] : [])].map((t, i) => (
          <button key={i} aria-pressed={tab === i} onClick={() => setTab(i)}>
            <span>
              {(i === 1 && passed) ||
              (i === 2 && quiz) ||
              (i === 3 && done.includes(l.id + '-debug')) ? (
                <Check size={14} />
              ) : (
                i + 1
              )}
            </span>{' '}
            {t}
          </button>
        ))}
      </div>
      <div
        className="coachScroll"
        ref={scroll}
        role="region"
        aria-labelledby="lessonHeading"
        tabIndex={0}
      >
        <div className="coachWrap">
          <div className="eyebrow">
            {l.topic} · {l.minutes} min
          </div>
          <h2 id="lessonHeading">{l.title}</h2>
          {tab === 0 && (
            <>
              <p>{l.description}</p>
              <p>{l.concept}</p>
              <div className="coachSection">
                <CodeXml size={17} /> Read the code
              </div>
              <div className="explainLines">
                {l.walkthrough.map(({ line, text }, i) => (
                  <button
                    key={i}
                    aria-pressed={row === i}
                    onClick={() => {
                      const selected = row === i ? -1 : i
                      setRow(selected)
                      onLine(selected === -1 ? 0 : line)
                    }}
                  >
                    <span className="ln">{line}</span>
                    <span>
                      <code>{l.source.split('\n')[line - 1].trim()}</code>
                      {text}
                    </span>
                  </button>
                ))}
              </div>
              {source !== l.source && <small>The line numbers refer to the original example.</small>}
              <div className="coachSection">
                <Play size={15} /> Run the example
              </div>
              <ol>
                {l.steps.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ol>
              <div className="outputLabel">Example output</div>
              <pre className="coachOutput">{l.expected}</pre>
              <MemoryTrace lesson={l} />
              {error && <div className="coachNote warn">{explainError(board.diagnostic)}</div>}
              <div className="coachActions">
                <button className="compact" disabled={running} onClick={() => onRun(false)}>
                  <Play size={15} /> Run code
                </button>
                <button className="gold" onClick={() => setTab(1)}>
                  Try the challenge <ArrowRight size={16} />
                </button>
              </div>
              <Recall lesson={l} />
            </>
          )}
          {(tab === 1 || tab === 3) && (
            <React.Fragment key={tab}>
              {debugging ? (
                <>
                  <div className="coachSection">
                    <CodeXml size={16} /> Debug lab
                  </div>
                  <p>{lab.prompt}</p>
                  <p>
                    This separate copy contains one mistake. Run it, predict where the result goes wrong,
                    then repair it. Your Practice code is saved separately.
                  </p>
                </>
              ) : (
                <p>{l.challenge}</p>
              )}
              <div className="outputLabel">Target output</div>
              <pre className="coachOutput">{exercise.goal}</pre>
              <p>
                Edit <code>main.c</code>, then check your output. The check runs your program with the
                starting sensor settings and compares every character, including line breaks.
              </p>
              <div className="coachActions">
                <button className="gold" disabled={board.phase === 'Building'} onClick={test}>
                  <CircleCheck size={16} />
                  {checking ? 'Checking…' : debugging ? 'Check fix' : 'Check my code'}
                </button>
                <button className="compact" onClick={onRestore}>
                  <RotateCcw size={14} /> Start over
                </button>
              </div>
              {checked && !checking && (
                <div role="status" className={'coachNote ' + (solved ? 'pass' : 'warn')}>
                  {error ? (
                    explainError(board.diagnostic)
                  ) : solved ? (
                    <>
                      <strong>Output matches!</strong>{' '}
                      {debugging
                        ? lab.explanation
                        : 'You reached the target. Try the quiz to explain how your code works.'}
                    </>
                  ) : ready ? (
                    <Compare actual={output} goal={exercise.goal} />
                  ) : (
                    'Finish the program before checking. Remove any breakpoints and try again.'
                  )}
                </div>
              )}
              {checking && board.frame?.time > 1000 && (
                <div className="coachNote warn">
                  Still running. Check that the loop can end and that main reaches return.
                </div>
              )}
              <details className="coachHelp">
                <summary>
                  <Lightbulb size={16} /> Show hint
                </summary>
                <p>{exercise.hint}</p>
              </details>
              <details
                className="coachHelp"
                open={answer}
                onToggle={(e) => setAnswer(e.currentTarget.open)}
              >
                <summary>
                  <CodeXml size={16} /> Compare with a solution
                </summary>
                {debugging && <p>{lab.explanation}</p>}
                <pre>{exercise.solution}</pre>
                <small>Compare the example with your code. Your edits stay in place.</small>
              </details>
              <button className="wide space" onClick={() => setTab(2)}>
                Take the quiz <ArrowRight size={15} />
              </button>
            </React.Fragment>
          )}
          {tab === 2 && (
            <>
              <div className="coachSection">
                <CircleHelp size={17} /> Check your understanding
              </div>
              <p>{l.question}</p>
              {l.choices.map((t, i) => (
                <button
                  key={t}
                  className={'choice ' + (i === choice ? (choice === l.answer ? 'right' : 'wrong') : '')}
                  onClick={() => {
                    setChoice(i)
                    if (i === l.answer) {
                      setQuiz(true)
                      finish(l.id + '-quiz')
                    }
                  }}
                >
                  {t}
                  {i === choice && (choice === l.answer ? <Check size={16} /> : <X size={16} />)}
                </button>
              ))}
              {choice != null && (
                <p role="status">
                  {choice === l.answer
                    ? 'Correct! ' + l.explanation
                    : 'Try again. Reread the explanation on the Learn tab, then choose another answer.'}
                </p>
              )}
              {passed && quiz && (
                <div className="coachNote pass">
                  <b>Lesson complete.</b> Both checks passed.
                </div>
              )}
              {!passed && (
                <button className="wide space" onClick={() => setTab(1)}>
                  Finish the coding challenge <ArrowRight size={16} />
                </button>
              )}
              <button
                className="wide gold space"
                onClick={() => (next ? select(next) : select(lessons[0]))}
              >
                {next ? 'Next · ' + next.title : 'Continue to Blink an LED'} <ArrowRight size={16} />
              </button>
            </>
          )}
        </div>
      </div>
    </section>
  )
}
