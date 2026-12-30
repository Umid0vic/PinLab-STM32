import { apiFetch, browserMode } from './api'
import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Clock3,
  Cpu,
  Download,
  Ellipsis,
  FileCode2,
  FileUp,
  Folder,
  GraduationCap,
  Maximize,
  Minimize,
  Pause,
  Play,
  Plus,
  RotateCcw,
  StepForward,
  TriangleAlert,
  SlidersHorizontal,
  Files,
  FolderDown,
  Boxes,
  ArrowLeft,
  CodeXml,
} from 'lucide-react'
import Appearance from './Appearance'
import Editor from './Editor'
import { Circuit, Control } from './Circuit'
import { Monitor } from './Monitor'
import { lessons } from './lessons'
import { attach, formatTime, download } from './hardware'
import { useWiring } from './useWiring'
import { breadExamples } from './breadExamples'
import { useBreadboard } from './useBreadboard'
import { useBoard } from './useBoard'
import { debugLabs } from './debugLabs.js'
import { cLessons } from './cLessons.js'
import { library, exportCube, saveBlob } from './projects'
import './palette.css'
import './style.css'
import './course.css'
import './cube.css'
import './appearance.css'
import './editor.css'
const Breadboard = React.lazy(() => import('./Breadboard.jsx'))
const Coach = React.lazy(() => import('./Coach'))
const CubeTools = React.lazy(() => import('./CubeTools'))
const FirmwareInfo = React.lazy(() => import('./CubeTools').then((m) => ({ default: m.FirmwareInfo })))

const Drawer = React.lazy(() => import('./Guides.jsx').then(({ Drawer }) => ({ default: Drawer })))

const custom = {
  title: 'My project',
  sensor: 'none',
  id: 'custom',
  source:
    '#include "lab.h"\n\nint main(void) {\n    // Set up the board here.\n\n    while (1) {\n        delay(100);\n    }\n}\n',
}
const customHal = {
  title: 'My HAL project',
  sensor: 'none',
  id: 'hal-custom',
  source: `#include "stm32f1xx_hal.h"

int main(void) {
    HAL_Init();

    // Enable peripheral clocks and configure pins here.

    while (1) {
        HAL_Delay(100);
    }
}
`,
}
const blank = { ...custom, title: 'My breadboard', id: 'breadboard', bread: true }
const circuits = breadExamples.map((example) => ({
  ...blank,
  id: 'bread-' + example.id,
  title: example.name,
  source: example.source,
  example,
}))
const projects = [customHal, custom, blank, ...circuits, ...lessons, ...cLessons]
function saved(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem('pinlab.v1.' + key)) ?? fallback
  } catch {
    return fallback
  }
}
function save(key, value) {
  try {
    localStorage.setItem('pinlab.v1.' + key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}
// Direct links to a built-in exercise leave the saved workspace intact.
const entryUrl = new URL(location.href)
const direct = projects.find((lesson) => lesson.id === entryUrl.searchParams.get('lesson'))
const active = direct?.id ?? saved('active', 'hal-i2c')
const initial = projects.find((l) => l.id === active) || custom
const projectGroups = [
  ['Workspace', [customHal, custom, blank]],
  ['Breadboard experiments', circuits],
  ['C basics · start here', cLessons],
  ['STM32 HAL', lessons.filter((l) => l.id.startsWith('hal-'))],
  ['Fundamentals · lab.h', lessons.filter((l) => !l.id.startsWith('hal-'))],
]
const driverNames = [
  'hal',
  'hal_i2c',
  'hal_spi',
  'hal_dma',
  'hal_uart',
  'hal_adc',
  'hal_adc_ex',
  'hal_gpio',
  'hal_rcc',
  'hal_cortex',
  'hal_tim',
  'hal_tim_ex',
  'hal_rcc_ex',
  'hal_gpio_ex',
  'hal_pwr',
  'hal_flash',
  'hal_flash_ex',
]
const driverFiles = [
  'stm32f1xx_hal_conf.h',
  'startup.c',
  ...driverNames.flatMap((f) => ['h', 'c'].map((ext) => 'stm32f1xx_' + f + '.' + ext)),
]

function defaultSensors(project) {
  return project.sensor === 'none' ? [] : [attach(project.sensor)]
}
function Workspace({ project, select, done, finish }) {
  const course = cLessons.includes(project)
  const imported = !!project.projectType
  const binary = !!project.image
  const [guide, setGuide] = useState(course)
  const [explain, setExplain] = useState(0)
  const [snapshot] = useState(() => saved(project.id, {}))
  const [files, setFiles] = useState(snapshot.files ?? project.files)
  const lab = debugLabs[project.id]
  const [debugging, setDebugging] = useState(false)
  const [debugSource, setDebugSource] = useState(snapshot.debugSource ?? lab?.source)
  const [lessonSource, setLessonSource] = useState(snapshot.source ?? project.source)
  const [labMarkers, setLabMarkers] = useState([])
  const [mainMarkers, setMainMarkers] = useState(snapshot.markers || [])
  const [source, setSource, markers, setMarkers] = debugging
    ? [debugSource, setDebugSource, labMarkers, setLabMarkers]
    : [lessonSource, setLessonSource, mainMarkers, setMainMarkers]
  const bread = useBreadboard(snapshot.bread, project)
  const [expanded, expand] = useState(false)
  const wiring = useWiring(snapshot, defaultSensors(project))
  const { sensors, change } = wiring
  const dropRef = useRef()
  function update(parts, placement) {
    wiring.update(parts, placement)
    if (parts.length > sensors.length)
      requestAnimationFrame(() => {
        if (controls.current) controls.current.scrollTop = controls.current.scrollHeight
      })
  }
  const [stored, setStored] = useState(true)
  const [headers, setHeaders] = useState({})
  const [exporting, setExporting] = useState(false)
  const hal =
    (imported && !binary) ||
    /^\s*#\s*include\s*[<"](?:stm32f1(?:xx(?:_hal(?:_[a-z0-9_]+)?)?|03xb)|main)\.h[>"]/m.test(source)

  const [file, setFile] = useState('main.c')
  const [panel, setPanel] = useState('serial')
  const [collapsed, setCollapsed] = useState(false)
  const [menu, setMenu] = useState('')
  const [page, setPage] = useState('')
  const [index, setIndex] = useState(0)
  const [pin, setPin] = useState(null)
  const [focus, setFocus] = useState(false)
  const [mobile, setMobile] = useState('board')
  const [revision, setRevision] = useState(0)
  const [notice, setNotice] = useState('')
  const [ratio, setRatio] = useState(0)
  const [split, setSplit] = useState(0)
  const input = useRef(),
    timer = useRef(),
    controls = useRef()
  function showPanel(name) {
    setPanel(name)
    setCollapsed(false)
    expand(false)
    setFile('main.c')
    setMobile('code')
  }
  const board = useBoard({
    source,
    wiring,
    bread: course && guide ? { ...bread, active: null } : bread,
    markers,
    files,
    image: project.image,
    initialRun:
      (project.example ? bread.enabled : !bread.enabled && ['light', 'hal-i2c'].includes(project.id)) &&
      source === project.source,
    showPanel,
  })
  const { phase, frame } = board
  const running = phase === 'Running',
    busy = phase === 'Building'
  const userFile = Object.hasOwn(files || {}, file)
  const ioc = file === 'project.ioc'
  const readOnly = file !== 'main.c' && !userFile
  const header = ioc ? project.ioc : headers[file]
  async function exportProject() {
    setExporting(true)
    try {
      await exportCube(source, files, project.archive)
      notify(
        imported
          ? 'Edited project exported. Review settings before building.'
          : 'CubeIDE project exported. See CUBEIDE.md in the ZIP.',
      )
      return true
    } catch (error) {
      notify(error.message)
      return false
    } finally {
      setExporting(false)
    }
  }
  const runText = busy ? 'Building…' : running ? 'Pause' : phase === 'Paused' ? 'Resume' : 'Run'
  function notify(s) {
    clearTimeout(timer.current)
    setNotice(s)
    timer.current = setTimeout(() => setNotice(''), 3200)
  }
  function open(p) {
    setMenu('')
    setPage(p)
  }
  function close() {
    setPage('')
  }
  function inspect(i) {
    setIndex(i)
    open('sensor')
  }
  function choosePin(p) {
    setPin(p)
    open('pin')
  }
  function toggle(id) {
    setMenu((m) => (m === id ? '' : id))
  }
  function activate(l) {
    setMenu('')
    close()
    if (l.id.startsWith('c-') && l.id === project.id) {
      setGuide(true)
      setMobile('board')
      setFocus(false)
    }
    if (l.bread && l.id === project.id) bread.setEnabled(true)
    if (l.id !== project.id) select(l)
  }
  function restart() {
    setMenu('')
    board.run('run', true)
  }
  function replace(text) {
    board.reset()
    setSource(text)
    setFile('main.c')
    setRevision((r) => r + 1)
    setMarkers([])
    close()
  }
  function restore() {
    setFiles(project.files)
    replace(debugging ? lab.source : project.source)
    wiring.restore(defaultSensors(project))
    bread.restore()
    expand(false)
  }
  async function load(e) {
    const file = e.target.files[0]
    if (!file) return
    e.target.value = ''
    if (file.size > 131072) {
      notify('Choose a C source file up to 128 KiB.')
      return
    }
    const text = await file.text()
    if (
      source !== (debugging ? lab.source : project.source) &&
      !confirm('Replace your current main.c with the selected file?')
    )
      return
    replace(text)
    setMobile('code')
  }
  useEffect(() => {
    setStored(
      !project.temporary &&
        save(project.id, {
          source: lessonSource,
          debugSource,
          sensors,
          wiring: wiring.state,
          bread: { enabled: bread.enabled, parts: bread.parts },
          markers: mainMarkers,
          files,
        }),
    )
  }, [lessonSource, debugSource, sensors, wiring.state, mainMarkers, files, bread.enabled, bread.parts])
  useEffect(() => {
    if (!readOnly || header) return
    const base = file === 'lab.h' ? '/api/' : '/api/drivers/'
    apiFetch(base + file)
      .then((r) => (r.ok ? r.text() : Promise.reject()))
      .then((text) => setHeaders((h) => ({ ...h, [file]: text })))
      .catch(() => {
        notify('Unable to load ' + file)
        setFile('main.c')
      })
  }, [file, header, readOnly])
  useEffect(() => {
    const outside = (e) => {
      if (!e.target.closest('.menuAnchor')) setMenu('')
    }
    const escape = (e) => {
      if (e.key === 'Escape') {
        setMenu('')
        if (!document.querySelector('dialog[open]')) setFocus(false)
      }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
      clearTimeout(timer.current)
    }
  }, [])
  const diag = board.diagnostic?.match(/^([^:\n]+):([0-9]+):[0-9]+: (?:fatal )?error:/m)
  useEffect(() => {
    if (phase === 'Error' && diag && Object.hasOwn(files || {}, diag[1])) setFile(diag[1])
  }, [phase, board.diagnostic])
  function lessonRun(challenge) {
    setFile('main.c')
    setPanel('serial')
    setCollapsed(false)
    if (!challenge) setMobile('code')
    if (challenge) {
      wiring.restore(defaultSensors(project))
      setMarkers([])
      setRevision((r) => r + 1)
    }
    restart()
  }
  function drag(e, vertical) {
    if (e.buttons !== 1 || !e.currentTarget.hasPointerCapture(e.pointerId)) return
    const box = e.currentTarget.parentElement.getBoundingClientRect()
    if (vertical) setRatio(Math.max(34, Math.min(66, (100 * (e.clientX - box.x)) / box.width)))
    else setSplit(Math.max(18, Math.min(70, (100 * (box.bottom - e.clientY)) / box.height)))
  }
  return (
    <main className={focus ? 'focus' : ''}>
      <header>
        <div className="brand">
          <img src="/chip.svg" width="34" height="34" alt="" />
          PinLab
        </div>
        <i className="bar" />
        <div className="menuAnchor project">
          <button
            className="projectBtn"
            title={project.title}
            onClick={() => toggle('projects')}
            aria-expanded={menu === 'projects'}
          >
            <Folder size={17} />
            <span>{project.title}</span>
            {(hal || course || binary) && (
              <small className="halMark">
                {imported ? (binary ? project.projectType : 'CUBE') : course ? 'C' : 'HAL'}
              </small>
            )}
            <ChevronDown size={15} />
          </button>
          {menu === 'projects' && (
            <div className="pop projects">
              <button onClick={() => open('cube')}>
                <Boxes size={16} /> Import Cube project
              </button>
              {projectGroups.map(([group, list]) => (
                <React.Fragment key={group}>
                  <small>{group}</small>
                  {list.map((l) => (
                    <button
                      key={l.id}
                      aria-current={l === project ? 'true' : undefined}
                      onClick={() => activate(l)}
                    >
                      {cLessons.includes(l) ? (
                        <span className="order">
                          C{String(cLessons.indexOf(l) + 1).padStart(2, '0')}
                        </span>
                      ) : !lessons.includes(l) ? (
                        <FileCode2 size={16} />
                      ) : (
                        <span className="order">{String(lessons.indexOf(l) + 1).padStart(2, '0')}</span>
                      )}
                      {l.title}
                      {l === project && <Check size={16} />}
                    </button>
                  ))}
                </React.Fragment>
              ))}
            </div>
          )}
        </div>
        <div className="spacer" />
        <button
          className="nav cubeNav"
          aria-label="Cube tools"
          title="Cube tools"
          onClick={() => open('cube')}
        >
          <Boxes size={19} />
          <span>Cube tools</span>
        </button>
        <button className="nav" aria-label="Lessons" title="Lessons" onClick={() => open('lessons')}>
          <GraduationCap size={19} />
          <span>Lessons</span>
        </button>
        <button
          className="nav"
          aria-label="Reference"
          title="Reference"
          onClick={() => open('reference')}
        >
          <BookOpen size={18} />
          <span>Reference</span>
        </button>
        <Appearance expanded={menu === 'theme'} toggle={() => toggle('theme')} />
        <i className="bar controlsBar" />
        <div className="runControls">
          <button
            className="gold run"
            aria-label={runText}
            title={runText + ' simulation'}
            disabled={busy}
            onClick={() => board.run()}
          >
            {running ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}
            <span>{runText}</span>
          </button>
          <button
            className="iconBtn"
            title="Step one ARM instruction"
            disabled={running || busy}
            onClick={() => board.run('step')}
          >
            <StepForward size={18} />
          </button>
          <button className="iconBtn" title="Restart board" onClick={restart} disabled={busy}>
            <RotateCcw size={17} />
          </button>
        </div>
        <div className="mobileNav">
          {['board', 'code'].map((m, i) => (
            <button
              key={m}
              className={mobile === m ? 'active' : ''}
              aria-pressed={mobile === m}
              onClick={() => setMobile(m)}
            >
              {i ? <FileCode2 size={16} /> : <Cpu size={16} />}
              {i
                ? binary
                  ? 'Firmware & monitor'
                  : 'Code & monitor'
                : course && guide
                  ? 'C lesson'
                  : 'Simulator'}
            </button>
          ))}
        </div>
      </header>
      <div
        className={
          'workspace mobile-' +
          mobile +
          (expanded && bread.enabled && !guide && !focus ? ' expandedBench' : '')
        }
        style={ratio ? { '--ratio': ratio + '%' } : {}}
      >
        <section className="workbench">
          {course && guide ? (
            <React.Suspense fallback={<div className="empty">Loading lesson…</div>}>
              <Coach
                lesson={project}
                {...{ board, source, finish, done }}
                select={activate}
                onLesson={() => open('lessons')}
                onLine={(line) => {
                  setExplain(line)
                  if (line) setFile('main.c')
                }}
                onBoard={() => {
                  setGuide(false)
                  setExplain(0)
                }}
                lab={lab}
                debugging={debugging}
                switchDebug={(value) => {
                  if (value === debugging) return
                  board.reset()
                  setFile('main.c')
                  setRevision((r) => r + 1)
                  setDebugging(value)
                }}
                onRun={lessonRun}
                onRestore={() => open('restore')}
              />
            </React.Suspense>
          ) : bread.enabled ? (
            <React.Suspense fallback={<div className="empty">Loading breadboard…</div>}>
              <Breadboard
                {...{ bread, project, frame, expanded, expand, blank, circuits }}
                power={board.power}
                onReset={restart}
                activate={activate}
                onClose={() => {
                  expand(false)
                  bread.setEnabled(false)
                }}
              />
            </React.Suspense>
          ) : (
            <>
              {course && (
                <button className="returnCoach" onClick={() => setGuide(true)}>
                  <ArrowLeft size={16} /> Back to C lesson
                </button>
              )}
              <Circuit
                {...{ sensors, frame, open, change, wiring, update, dropRef, notify }}
                onBreadboard={() => bread.setEnabled(true)}
                openSensor={inspect}
                onReset={restart}
                onPin={choosePin}
              />
              <div className="inputs" ref={controls}>
                <div className="trayTop">
                  <SlidersHorizontal size={16} />
                  Sensor inputs
                  {sensors.length > 0 && <span className="sensorCount">{sensors.length}</span>}
                  <div className="spacer" />
                  <button
                    aria-label="Reset sensor inputs"
                    title="Reset sensor inputs"
                    disabled={!sensors.length}
                    onClick={wiring.resetInputs}
                  >
                    <RotateCcw size={15} />
                  </button>
                </div>
                <div className="controlList">
                  {sensors.map((s, i) => (
                    <Control
                      key={s.kind}
                      s={s}
                      device={wiring.devices[i]}
                      onChange={(v) => change(i, v)}
                      onOpen={() => inspect(i)}
                    />
                  ))}
                  {!sensors.length && (
                    <button className="plugIn" onClick={() => open('sensors')}>
                      <Plus size={16} />
                      Connect a sensor
                    </button>
                  )}
                </div>
              </div>
            </>
          )}
        </section>
        <div
          className="vDivider"
          onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
          onPointerMove={(e) => drag(e, true)}
          onDoubleClick={() => setRatio(0)}
        />
        <section
          className={'codePane ' + (collapsed ? 'minimized' : '')}
          style={split ? { '--split': split + '%' } : {}}
        >
          <div className="fileBar">
            {binary && (
              <button className="fileTab chosen">
                <Cpu size={15} /> {project.projectType} firmware
              </button>
            )}
            {(binary ? [] : hal ? ['main.c'] : ['main.c', 'lab.h']).map((name, i) => (
              <button
                key={name}
                onClick={() => setFile(name)}
                className={'fileTab ' + (name === file ? 'chosen' : '')}
              >
                <span className={i ? 'fileH' : 'fileC'}>{i ? 'H' : 'C'}</span>
                {name}
              </button>
            ))}
            {imported && !binary && (
              <div className="menuAnchor driverAnchor projectFiles">
                <button
                  onClick={() => toggle('sources')}
                  className={'fileTab driverTab ' + (userFile || readOnly ? 'chosen' : '')}
                  aria-label="Project files"
                  title={userFile ? file : 'Project files'}
                >
                  <Files size={15} />
                  <span>
                    {userFile
                      ? file.split('/').at(-1)
                      : ioc
                        ? 'project.ioc'
                        : readOnly
                          ? file
                          : 'Project files'}
                  </span>
                  <ChevronDown size={13} />
                </button>
                {menu === 'sources' && (
                  <div className="pop driverFiles cubeFiles">
                    <small>Application · editable</small>
                    {['main.c', ...Object.keys(files || {}).sort()].map((n) => (
                      <button
                        key={n}
                        onClick={() => {
                          setFile(n)
                          setMenu('')
                        }}
                      >
                        <span className={n.endsWith('.h') ? 'fileH' : 'fileC'}>
                          {n.endsWith('.h') ? 'H' : 'C'}
                        </span>
                        {n === 'main.c' ? project.main : n}
                      </button>
                    ))}
                    {project.ioc && (
                      <>
                        <small>CubeMX · Read only</small>
                        <button
                          onClick={() => {
                            setFile('project.ioc')
                            setMenu('')
                          }}
                        >
                          <Boxes size={16} /> project.ioc
                        </button>
                      </>
                    )}
                    <small>HAL drivers · Read only</small>
                    {driverFiles.map((f) => (
                      <button
                        key={f}
                        onClick={() => {
                          setFile(f)
                          setMenu('')
                        }}
                      >
                        <span className={f.endsWith('.h') ? 'fileH' : 'fileC'}>
                          {f.endsWith('.h') ? 'H' : 'C'}
                        </span>
                        {f}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
            {hal && !imported && (
              <div className="menuAnchor driverAnchor">
                <button
                  onClick={() => toggle('drivers')}
                  className={'fileTab driverTab ' + (readOnly ? 'chosen' : '')}
                  aria-label="HAL drivers"
                  title={readOnly ? file : 'Read the STM32 HAL driver sources'}
                >
                  <Files size={15} />
                  <span>{readOnly ? file.replace('stm32f1xx_', '') : 'HAL drivers'}</span>
                  <ChevronDown size={13} />
                </button>
                {menu === 'drivers' && (
                  <div className="pop driverFiles">
                    <small>STM32F1 HAL v1.1.10 · Read only</small>
                    {driverFiles.map((f) => (
                      <button
                        key={f}
                        onClick={() => {
                          setFile(f)
                          setMenu('')
                        }}
                      >
                        <span className={f.endsWith('.h') ? 'fileH' : 'fileC'}>
                          {f.endsWith('.h') ? 'H' : 'C'}
                        </span>
                        {f}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
            {debugging && <span className="debugTag">Debug lab</span>}
            <div className="spacer" />
            <span
              className="saveStatus"
              title={stored ? 'Saved in this browser' : 'Browser storage unavailable'}
            >
              {stored ? <Check size={14} /> : <TriangleAlert size={14} />}
              {stored ? 'Saved' : 'Not saved'}
            </span>
            <i className="bar" />
            {hal && (
              <button
                className="exportBtn"
                title="Export project for STM32F103C8"
                aria-label="Export project"
                disabled={exporting}
                onClick={exportProject}
              >
                <FolderDown size={16} />
                <span>{exporting ? 'Exporting…' : 'Export project'}</span>
              </button>
            )}
            <button
              title={focus ? 'Show circuit' : 'Expand editor'}
              className="expand"
              onClick={() => setFocus(!focus)}
            >
              {focus ? <Minimize size={16} /> : <Maximize size={16} />}
            </button>
            <div className="menuAnchor">
              <button aria-label="File options" onClick={() => toggle('files')}>
                <Ellipsis size={19} />
              </button>
              {menu === 'files' && (
                <div className="pop files" onClick={() => setMenu('')}>
                  <button onClick={() => open('cube')}>
                    <Boxes size={16} /> Cube tools
                  </button>
                  {!binary && (
                    <button
                      disabled={readOnly && !header}
                      onClick={() =>
                        download(
                          file.split('/').at(-1),
                          readOnly ? header : userFile ? files[file] : source,
                        )
                      }
                    >
                      <Download size={16} />
                      Download {file.split('/').at(-1)}
                    </button>
                  )}
                  {hal && (
                    <button onClick={exportProject}>
                      <FolderDown size={16} />
                      Download Blue Pill project
                    </button>
                  )}
                  {!imported && (
                    <button onClick={() => input.current.click()}>
                      <FileUp size={16} />
                      Import C file
                    </button>
                  )}
                  {board.id && !binary && (
                    <a
                      href={'/api/firmware/' + board.id}
                      download="pinlab.elf"
                      onClick={async (event) => {
                        if (!browserMode) return
                        event.preventDefault()
                        try {
                          const response = await apiFetch('/api/firmware/' + board.id)
                          if (!response.ok) throw Error('Firmware download failed.')
                          saveBlob('pinlab.elf', await response.blob())
                        } catch (error) {
                          notify(error.message)
                        }
                      }}
                    >
                      <Cpu size={16} />
                      Download simulator ELF
                    </a>
                  )}
                  {!binary && (
                    <button onClick={() => open('restore')}>
                      <RotateCcw size={16} />
                      Restore original code
                    </button>
                  )}
                </div>
              )}
              <input ref={input} hidden type="file" accept=".c,.txt" onChange={load} />
            </div>
          </div>
          {binary ? (
            <React.Suspense fallback={null}>
              <FirmwareInfo {...{ project, frame }} />
            </React.Suspense>
          ) : !readOnly || header ? (
            <Editor
              key={file + revision}
              code={readOnly ? header : userFile ? files[file] : source}
              canBreak={file === 'main.c'}
              readOnly={readOnly}
              filename={file}
              onChange={(text) => {
                if (userFile) setFiles((f) => ({ ...f, [file]: text }))
                else setSource(text)
                board.edit()
              }}
              markers={file === 'main.c' ? markers : []}
              onBreaks={setMarkers}
              onRun={restart}
              line={
                diag && diag[1] === file
                  ? +diag[2]
                  : file !== 'main.c'
                    ? 0
                    : phase === 'Paused'
                      ? frame?.line
                      : explain
              }
              error={!!diag && diag[1] === file}
            />
          ) : (
            <div className="empty">Loading source…</div>
          )}
          <div
            className="hDivider"
            onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
            onPointerMove={(e) => drag(e, false)}
            onDoubleClick={() => setSplit(0)}
          />
          <Monitor {...{ board, panel, setPanel, collapsed, setCollapsed }} />
        </section>
      </div>
      <footer>
        <span className={'status ' + phase}>
          <b />
          {frame?.break && phase === 'Paused' ? 'Breakpoint' : phase}
        </span>
        <i className="bar" />
        <span className="time">
          <Clock3 size={14} />
          {formatTime(frame?.time)}
        </span>
        <i className="bar detail" />
        <span className="detail">STM32F103C8T6</span>
        {browserMode && (
          <span className="detail" title="Compiler and emulator run on this device">
            Browser experiment
          </span>
        )}
        <span className="detail">
          <b className="sep" />
          ARM Cortex-M3
        </span>
        <span className="detail">
          <b className="sep" />
          {(frame?.clockHz || 8000000) / 1000000} MHz
        </span>
        <div className="spacer" />
        {course && (
          <button
            onClick={() => {
              setGuide(true)
              setMobile('board')
              setFocus(false)
            }}
          >
            <CodeXml size={16} /> C lesson <ChevronRight size={14} />
          </button>
        )}
        {!course && !imported && (
          <button
            className="startC"
            onClick={() => activate(cLessons.find((l) => !done.includes(l.id)) || cLessons[0])}
          >
            <CodeXml size={16} /> {done.some((d) => d.startsWith('c-')) ? 'Continue C' : 'Learn C'}
          </button>
        )}
        {imported && (
          <button onClick={() => open('cube')}>
            <Boxes size={16} /> Cube tools
          </button>
        )}
        {lessons.includes(project) && (
          <button onClick={() => open('lesson')}>
            <BookOpen size={15} />
            Lesson guide
            <ChevronRight size={14} />
          </button>
        )}
      </footer>
      {page === 'cube' ? (
        <React.Suspense fallback={null}>
          <CubeTools {...{ project, board, close, select, hal, exportProject, exporting }} />
        </React.Suspense>
      ) : (
        page && (
          <React.Suspense fallback={null}>
            <Drawer
              {...{
                page,
                project,
                open,
                close,
                done,
                finish,
                frame,
                hal,
                sensors,
                wiring,
                update,
                index,
                pin,
                inspect,
                choosePin,
                restore,
              }}
              startDrop={(...args) => dropRef.current?.(...args)}
              select={activate}
            />
          </React.Suspense>
        )
      )}
      {notice && (
        <div className="notice" role="status">
          {notice}
        </div>
      )}
    </main>
  )
}
function App() {
  const [project, set] = useState(active.startsWith('cube-') ? null : initial)
  useEffect(() => {
    if (!project)
      library('get', active)
        .then((p) => set(p || initial))
        .catch(() => set(initial))
  }, [])
  const [done, setDone] = useState(() => saved('done', []))
  function select(l) {
    if (entryUrl.searchParams.has('lesson')) {
      entryUrl.searchParams.delete('lesson')
      history.replaceState(history.state, '', entryUrl)
    }
    save('active', l.id)
    set(l)
  }
  function finish(id) {
    setDone((prev) => {
      if (prev.includes(id)) return prev
      const a = [...prev, id]
      save('done', a)
      return a
    })
  }
  if (!project) return <div className="empty">Opening your project…</div>
  return <Workspace key={project.id} {...{ project, select, done, finish }} />
}
createRoot(document.getElementById('root')).render(<App />)
