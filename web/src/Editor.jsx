import React, { useEffect, useRef, useLayoutEffect } from 'react'
import { EditorState, StateEffect, StateField, RangeSet } from '@codemirror/state'
import {
  EditorView,
  lineNumbers,
  gutter,
  GutterMarker,
  Decoration,
  keymap,
  drawSelection,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
} from '@codemirror/view'
import { history, historyKeymap, defaultKeymap, indentWithTab } from '@codemirror/commands'
import {
  syntaxHighlighting,
  HighlightStyle,
  bracketMatching,
  indentUnit,
  foldKeymap,
} from '@codemirror/language'
import {
  closeBrackets,
  closeBracketsKeymap,
  autocompletion,
  completionKeymap,
} from '@codemirror/autocomplete'
import { searchKeymap, highlightSelectionMatches } from '@codemirror/search'
import { cpp, cppLanguage } from '@codemirror/lang-cpp'
import { tags as t } from '@lezer/highlight'

const activeLine = StateEffect.define()
const lineHighlight = StateField.define({
  create: () => Decoration.none,
  update(old, tr) {
    for (const e of tr.effects)
      if (e.is(activeLine)) {
        const { line, error } = e.value
        return line && line <= tr.state.doc.lines && line > 0
          ? Decoration.set([
              Decoration.line({ class: error ? 'errorLine' : 'pausedLine' }).range(
                tr.state.doc.line(line).from,
              ),
            ])
          : Decoration.none
      }
    return tr.docChanged ? Decoration.none : old
  },
  provide: (f) => EditorView.decorations.from(f),
})
class Dot extends GutterMarker {
  toDOM() {
    const b = document.createElement('span')
    b.className = 'breakDot'
    b.title = 'Remove breakpoint'
    return b
  }
}
const red = new Dot()
const toggle = StateEffect.define()
const marks = StateField.define({
  create: () => RangeSet.empty,
  update(old, tr) {
    let result = old.map(tr.changes)
    for (const e of tr.effects)
      if (e.is(toggle)) {
        let exists = false
        result.between(e.value, e.value, () => {
          exists = true
        })
        result = exists
          ? result.update({ filter: (from) => from !== e.value })
          : result.update({ add: [red.range(e.value)] })
      }
    return result
  },
})

// Theme changes must preserve undo history, the current selection and breakpoints.
const style = HighlightStyle.define([
  { tag: [t.keyword, t.controlKeyword, t.definitionKeyword], color: 'var(--code-keyword)' },
  { tag: [t.typeName, t.standard(t.typeName)], color: 'var(--code-type)' },
  {
    tag: [t.function(t.variableName), t.function(t.definition(t.variableName))],
    color: 'var(--code-call)',
  },
  { tag: [t.operator, t.punctuation, t.brace], color: 'var(--code-symbol)' },
  { tag: [t.string, t.special(t.string), t.character], color: 'var(--code-string)' },
  { tag: [t.number, t.bool], color: 'var(--code-number)' },
  { tag: [t.macroName, t.meta, t.processingInstruction], color: 'var(--code-directive)' },
  { tag: t.comment, color: 'var(--code-comment)' },
])
const completions =
  'digitalRead digitalWrite analogRead pwmWrite pinMode delay delayUs millis micros distanceCm serialBegin serialPrint serialPrintInt serialWrite serialRead'
    .split(' ')
    .map((label) => ({ label, type: 'function' }))
const halCompletions = [
  'HAL_Init',
  'HAL_GetTick',
  'HAL_Delay',
  'HAL_GPIO_Init',
  'HAL_GPIO_WritePin',
  'HAL_GPIO_ReadPin',
  'HAL_GPIO_TogglePin',
  'HAL_UART_Init',
  'HAL_UART_Transmit',
  'HAL_UART_Receive',
  'HAL_UART_Transmit_DMA',
  'HAL_UART_Receive_DMA',
  'HAL_UART_RxCpltCallback',
  'HAL_UART_TxCpltCallback',
  'HAL_UART_IRQHandler',
  'HAL_I2C_Init',
  'HAL_I2C_Mem_Read',
  'HAL_I2C_Mem_Write',
  'HAL_I2C_Mem_Read_DMA',
  'HAL_I2C_Mem_Write_DMA',
  'HAL_I2C_MemRxCpltCallback',
  'HAL_I2C_MemTxCpltCallback',
  'HAL_I2C_ErrorCallback',
  'HAL_I2C_EV_IRQHandler',
  'HAL_I2C_ER_IRQHandler',
  'HAL_I2C_Master_Transmit',
  'HAL_I2C_Master_Receive',
  'HAL_I2C_IsDeviceReady',
  'HAL_SPI_Init',
  'HAL_SPI_TransmitReceive',
  'HAL_SPI_TransmitReceive_DMA',
  'HAL_SPI_TxRxCpltCallback',
  'HAL_SPI_ErrorCallback',
  'HAL_SPI_IRQHandler',
  'HAL_SPI_Transmit',
  'HAL_SPI_Receive',
  'HAL_ADC_Init',
  'HAL_ADCEx_Calibration_Start',
  'HAL_ADC_Start',
  'HAL_ADC_PollForConversion',
  'HAL_ADC_Start_DMA',
  'HAL_ADC_Stop_DMA',
  'HAL_ADC_ConvCpltCallback',
  'HAL_ADC_GetValue',
  'HAL_ADC_ConfigChannel',
  'HAL_DMA_Init',
  'HAL_DMA_Start',
  'HAL_DMA_Start_IT',
  'HAL_DMA_PollForTransfer',
  'HAL_DMA_IRQHandler',
  '__HAL_LINKDMA',
  ...['GPIOA', 'GPIOB', 'GPIOC', 'USART1', 'SPI1', 'I2C1', 'ADC1', 'DMA1', 'TIM3'].map(
    (name) => '__HAL_RCC_' + name + '_CLK_ENABLE',
  ),
  'HAL_NVIC_EnableIRQ',
  'HAL_NVIC_SetPriority',
].map((label) => ({ label, type: 'function' }))
const cfg = {
  mousedown: (view, line, e) => {
    e.preventDefault()
    view.dispatch({ effects: toggle.of(view.state.doc.lineAt(line.from).from) })
    return true
  },
}
export default function Editor({
  code,
  filename,
  readOnly,
  onChange,
  onBreaks,
  canBreak = true,
  markers,
  line,
  error,
  onRun,
}) {
  const host = useRef(),
    view = useRef(),
    cb = useRef()
  cb.current = { onChange, onBreaks, onRun }
  useLayoutEffect(() => {
    const v = (view.current = new EditorView({
      parent: host.current,
      doc: code,
      extensions: [
        marks,
        ...(readOnly || !canBreak
          ? []
          : [gutter({ class: 'breaks', markers: (v) => v.state.field(marks), domEventHandlers: cfg })]),
        lineNumbers(readOnly || !canBreak ? {} : { domEventHandlers: cfg }),
        highlightActiveLineGutter(),
        highlightActiveLine(),
        lineHighlight,
        EditorState.readOnly.of(!!readOnly),
        EditorView.editable.of(!readOnly),
        EditorView.contentAttributes.of({
          'aria-label': readOnly ? filename : 'C source editor',
          spellcheck: 'false',
        }),
        EditorState.tabSize.of(4),
        indentUnit.of('    '),
        history(),
        bracketMatching(),
        cpp(),
        syntaxHighlighting(style),
        drawSelection(),
        highlightSpecialChars(),
        EditorView.lineWrapping,
        closeBrackets(),
        autocompletion(),
        highlightSelectionMatches(),
        cppLanguage.data.of({
          autocomplete: (ctx) => {
            const word = ctx.matchBefore(/\w*/)
            if (!word || (word.from === word.to && !ctx.explicit)) return null
            const text = ctx.state.doc.toString()
            const options = /#\s*include\s*[<"](?:stm32f1|main\.h)/.test(text)
              ? halCompletions
              : completions
            return { from: word.from, options, validFor: /^\w*$/ }
          },
        }),
        keymap.of([
          {
            key: 'Mod-Enter',
            run: () => {
              cb.current.onRun()
              return true
            },
          },
          indentWithTab,
          ...closeBracketsKeymap,
          ...defaultKeymap,
          ...searchKeymap,
          ...historyKeymap,
          ...completionKeymap,
          ...foldKeymap,
        ]),
        EditorView.updateListener.of((u) => {
          if (u.docChanged) cb.current.onChange(u.state.doc.toString())
          if (
            !readOnly &&
            canBreak &&
            (u.docChanged || u.transactions.some((t) => t.effects.some((e) => e.is(toggle))))
          ) {
            const lines = []
            u.state
              .field(marks)
              .between(0, u.state.doc.length, (p) => lines.push(u.state.doc.lineAt(p).number))
            cb.current.onBreaks(lines)
          }
        }),
      ],
    }))
    if (!readOnly && markers.length)
      v.dispatch({
        effects: markers
          .filter((n) => n > 0 && n <= v.state.doc.lines)
          .map((n) => toggle.of(v.state.doc.line(n).from)),
      })
    // CodeMirror observes its scrolling viewport. Text zoom also changes the
    // wrapped line heights when that viewport stays the same size.
    const resize = new ResizeObserver(() => v.requestMeasure())
    resize.observe(v.contentDOM)
    return () => {
      resize.disconnect()
      v.destroy()
    }
  }, [])
  useEffect(() => {
    const v = view.current
    if (!v || readOnly) return
    const effects = [activeLine.of({ line, error })]
    if (line > 0 && line <= v.state.doc.lines)
      effects.push(EditorView.scrollIntoView(v.state.doc.line(line).from, { y: 'nearest' }))
    v.dispatch({ effects })
  }, [line, error, readOnly])
  return (
    <div
      ref={host}
      className={'editor ' + (readOnly ? 'readonly' : '')}
      data-breakpoints={!readOnly && canBreak}
    />
  )
}
