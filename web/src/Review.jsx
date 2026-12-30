import React, { useEffect, useRef, useState } from 'react'
import { ArrowRight, BookOpen, Check, ChevronLeft, ExternalLink, RotateCcw } from 'lucide-react'
import { reviewFor, site } from './review'
import { cLessons } from './cLessons.js'

export function Reading({ lesson }) {
  const card = reviewFor(lesson.id)
  return (
    <a className="reading" href={card.url} target="_blank" rel="noreferrer">
      <BookOpen size={15} /> C, byte by byte · Chapter {card.chapter} <ExternalLink size={13} />
    </a>
  )
}

export function Recall({ lesson }) {
  const card = reviewFor(lesson.id)
  return (
    <div className="recall">
      <div className="eyebrow">Flashcard · Try from memory</div>
      <strong>{card.question}</strong>
      <details>
        <summary>Reveal answer</summary>
        <p>{card.answer}</p>
      </details>
      <Reading lesson={lesson} />
    </div>
  )
}

export function ReviewDeck({ go, exit }) {
  const [queue, setQueue] = useState(cLessons)
  const [open, setOpen] = useState(false)
  const action = useRef(null)
  const restoreFocus = useRef(false)
  const l = queue[0]
  useEffect(() => {
    if (restoreFocus.current) action.current?.focus()
    restoreFocus.current = false
  }, [open, queue])
  function advance(revisit) {
    restoreFocus.current = true
    setOpen(false)
    setQueue((q) => (revisit ? [...q.slice(1), l] : q.slice(1)))
  }
  return (
    <div className="deck">
      <button className="backDeck" onClick={exit}>
        <ChevronLeft size={16} /> C basics
      </button>
      <div className="eyebrow">Flashcards · {queue.length} remaining</div>
      <div
        className="track"
        role="progressbar"
        aria-label="Flashcards reviewed"
        aria-valuenow={cLessons.length - queue.length}
        aria-valuemax={cLessons.length}
      >
        <span style={{ width: 100 - (100 * queue.length) / cLessons.length + '%' }} />
      </div>
      {l ? (
        <div key={l.id} className="deckCard">
          <small>
            C{cLessons.indexOf(l) + 1} · {l.title}
          </small>
          <h3 id="reviewQuestion">{reviewFor(l.id).question}</h3>
          {open ? (
            <>
              <p role="status">{reviewFor(l.id).answer}</p>
              <div className="coachActions">
                <button ref={action} className="compact" onClick={() => advance(true)}>
                  <RotateCcw size={14} /> Review again
                </button>
                <button className="gold" onClick={() => advance(false)}>
                  Got it <Check size={15} />
                </button>
              </div>
            </>
          ) : (
            <button
              ref={action}
              className="wide gold space"
              aria-describedby="reviewQuestion"
              onClick={() => {
                restoreFocus.current = true
                setOpen(true)
              }}
            >
              Reveal answer
            </button>
          )}
          <button className="wide space" onClick={() => go(l)}>
            Open this lesson <ArrowRight size={14} />
          </button>
          <Reading lesson={l} />
        </div>
      ) : (
        <>
          <h3>All cards reviewed</h3>
          <button
            ref={action}
            className="wide gold"
            onClick={() => {
              restoreFocus.current = true
              setQueue(cLessons)
            }}
          >
            Review again
          </button>
        </>
      )}
      <p>
        These STM32 questions draw on the C topics in{' '}
        <a className="reading" href={site} target="_blank" rel="noreferrer">
          C, byte by byte <ExternalLink size={13} />
        </a>
        . Practice and Quiz record your lesson progress separately.
      </p>
    </div>
  )
}
