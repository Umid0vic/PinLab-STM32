import { apiFetch, browserMode } from './api'
import React, { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  Check,
  Cpu,
  Download,
  FileArchive,
  FileUp,
  FolderOpen,
  Trash2,
  TriangleAlert,
  Usb,
  X,
} from 'lucide-react'
import { library, inspect, downloadKit, saveBlob } from './projects'
import { hex } from './hardware'

function Report({ item }) {
  const entries = Object.entries(item.pins || {})
  const labels = item.labels || {}
  return (
    <div className="cubeReport">
      <strong>{item.title}</strong>
      <div>
        {item.projectType} · {item.image ? item.size + ' flash bytes' : item.mcu || 'Check MCU'}
      </div>
      {item.main && (
        <p>
          {item.main} · {Object.keys(item.files).length + 1} editable C and header files
        </p>
      )}
      {item.image && (
        <p>
          Stack <code>{hex(item.stack)}</code> · Reset <code>{hex(item.reset)}</code>
        </p>
      )}
      {item.warnings.map((w, i) => (
        <div className="cubeWarning" key={i}>
          <TriangleAlert size={14} />
          {w}
        </div>
      ))}
      {entries.length > 0 && (
        <details open={entries.length <= 8}>
          <summary>{entries.length} configured pins</summary>
          <div className="cubePins">
            {entries.map(([pin, signal]) => (
              <div key={pin}>
                <code>{pin}</code>
                <span>{signal}</span>
                <b>{labels[pin]}</b>
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  )
}

export default function CubeTools({ project, board, close, select, hal, exportProject, exporting }) {
  const dlg = useRef(),
    input = useRef()
  const [tab, setTab] = useState(0)
  const [pending, setPending] = useState(null)
  const [busy, setBusy] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState('')
  const [items, setItems] = useState([])
  const [temporary, setTemporary] = useState(false)
  const binary = !!project.image
  const active = !!project.projectType
  const feedback = error && (
    <div role="alert" className="coachNote warn">
      {error}
    </div>
  )
  useEffect(() => {
    const d = dlg.current
    d.showModal()
    library('list')
      .then(setItems)
      .catch(() => setTemporary(true))
    return () => d.close()
  }, [])
  async function act(fn) {
    setError('')
    setBusy(true)
    try {
      await fn()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  function load(file) {
    setPending(null)
    if (file) act(async () => setPending(await inspect(file)))
  }
  async function openItem(item) {
    if (!item) throw Error('The saved project could not be opened.')
    if (item === pending) {
      try {
        await library('put', item)
      } catch {
        if (
          !confirm(
            'Browser storage is unavailable. Open a temporary copy? Export it before leaving this project.',
          )
        )
          return
        item.temporary = true
      }
    }
    close()
    select(item)
  }
  function remove(item) {
    if (!confirm('Remove ' + item.title + ' and its edits from this browser?')) return
    act(async () => {
      await library('delete', item.id)
      localStorage.removeItem('pinlab.v1.' + item.id)
      setItems(await library('list'))
    })
  }
  return (
    <dialog
      className="drawer cubeTools"
      aria-label="Cube tools"
      ref={dlg}
      onCancel={close}
      onClick={(e) => {
        if (e.target === dlg.current) close()
      }}
    >
      <div className="drawerTop">
        <span>Cube tools</span>
        <button aria-label="Close" onClick={close}>
          <X size={20} />
        </button>
      </div>
      <div className="drawerBody">
        <h2>STM32F103C8</h2>
        <div className="paths" role="group" aria-label="Cube tools sections">
          {['Import', 'Project', 'Flash'].map((t, i) => (
            <button
              key={i}
              aria-pressed={i === tab}
              onClick={() => {
                setTab(i)
                setError('')
              }}
            >
              {t}
            </button>
          ))}
        </div>
        {tab === 0 && (
          <>
            <p>
              Zip one STM32CubeIDE or CubeMX project folder, including its generated C code, headers,{' '}
              <code>.ioc</code> and IDE files. Keep the folder structure intact.
            </p>
            <input
              hidden
              ref={input}
              type="file"
              accept=".zip,.ioc,.elf,.bin,.hex"
              onChange={(e) => {
                load(e.target.files[0])
                e.target.value = ''
              }}
            />
            <button
              className="dropCube"
              disabled={busy}
              data-dragging={dragging}
              aria-busy={busy}
              onClick={() => input.current.click()}
              onDragOver={(e) => {
                e.preventDefault()
                if (!busy && e.dataTransfer.types.includes('Files')) {
                  e.dataTransfer.dropEffect = 'copy'
                  setDragging(true)
                }
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault()
                setDragging(false)
                if (!busy) load(e.dataTransfer.files[0])
              }}
            >
              <FileUp size={26} />
              <b>
                {busy
                  ? 'Opening…'
                  : dragging
                    ? 'Drop to inspect this file'
                    : 'Choose a file or drop it here'}
              </b>
              <span>ZIP · IOC · ELF · HEX · BIN &nbsp; / &nbsp; 16 MiB max</span>
            </button>
            {feedback}
            {pending && (
              <>
                <Report item={pending} />
                {pending.projectType !== 'IOC' ? (
                  <button
                    disabled={busy}
                    className="wide gold space"
                    onClick={() => act(() => openItem(pending))}
                  >
                    {pending.image ? 'Open firmware' : 'Open project'} <ArrowRight size={16} />
                  </button>
                ) : (
                  <p>
                    In CubeMX, open this configuration and select <b>Generate Code</b>. Upload the
                    resulting project ZIP here.
                  </p>
                )}
              </>
            )}
            {!pending && (
              <div className="cubeSample">
                <button
                  disabled={busy}
                  onClick={() =>
                    act(async () => {
                      const resp = await apiFetch('/api/cube/example')
                      if (!resp.ok) throw Error('Sample unavailable. Try again.')
                      setPending(await inspect(new File([await resp.blob()], 'BluePill-demo.zip')))
                    })
                  }
                >
                  <FileArchive size={16} /> Try a sample project
                </button>
                <a
                  href="/api/cube/example"
                  onClick={async (event) => {
                    if (!browserMode) return
                    event.preventDefault()
                    await act(async () => {
                      const response = await apiFetch('/api/cube/example')
                      if (!response.ok) throw Error('Sample unavailable. Try again.')
                      saveBlob('BluePill-demo.zip', await response.blob())
                    })
                  }}
                  download="BluePill-demo.zip"
                  aria-label="Download sample project"
                  title="Download sample project"
                >
                  <Download size={16} />
                </a>
              </div>
            )}
            {items.length > 0 && (
              <>
                <h3>Saved in this browser</h3>
                {items.map((item) => (
                  <div key={item.id} className="cubeEntry">
                    <button
                      disabled={busy}
                      onClick={() => act(async () => openItem(await library('get', item.id)))}
                    >
                      <FolderOpen size={16} />
                      <span>{item.title}</span>
                      <small>{item.projectType}</small>
                      {item.id === project.id && <Check size={16} />}
                    </button>
                    {item.id !== project.id && (
                      <button
                        disabled={busy}
                        aria-label={'Remove ' + item.title}
                        onClick={() => remove(item)}
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                ))}
              </>
            )}
            {temporary && (
              <p>Browser storage is unavailable. Export your edits before switching projects.</p>
            )}
            <h3>Which file should I use?</h3>
            <p>
              <b>Project ZIP</b> lets you edit multiple C files and run them with PinLab’s STM32F1 HAL
              and startup. Export your changes back into the original project.
            </p>
            <p>
              <b>ELF, HEX or BIN</b> runs the flash image built by your toolchain. Pick the ELF in your
              CubeIDE Debug or Release folder for the closest match. Use Cortex-M3 firmware linked at
              0x08000000.
            </p>
            <p>
              <b>IOC</b> displays CubeMX pin assignments. A configuration alone has no executable code.
            </p>
            <small>
              Only open projects you trust. PinLab sends selected files to your simulator for processing.
              Imported projects are saved in this browser. Check project scripts and IDE settings before
              building locally.
            </small>
          </>
        )}
        {tab === 1 && (
          <>
            {active ? (
              <Report item={project} />
            ) : (
              <>
                <h3>{project.title}</h3>
                <p>
                  {hal
                    ? 'Your HAL code can be exported as a CubeIDE Makefile project with ST drivers and startup.'
                    : 'This exercise uses simulator helpers. Choose a lesson under STM32 HAL or import a Cube project to build for hardware.'}
                </p>
              </>
            )}
            {!binary && hal && (
              <>
                <button
                  className="wide gold space"
                  disabled={exporting}
                  onClick={() =>
                    act(async () => {
                      if (await exportProject()) close()
                    })
                  }
                >
                  <Download size={15} /> {active ? 'Export edited ZIP' : 'Export CubeIDE project'}
                </button>
                <ol>
                  <li>Extract the ZIP outside the IDE workspace.</li>
                  <li>
                    {active
                      ? 'Open the original .project in CubeIDE or open the .ioc in CubeMX. If no IDE metadata is present, use the build system supplied with your project.'
                      : 'In CubeIDE, choose File → Import → General → Existing Projects into Workspace. Select the extracted folder. Read CUBEIDE.md for the toolchain settings.'}
                  </li>
                  <li>
                    Build locally. Check board clocks, linker layout and wiring before programming.
                  </li>
                </ol>
                <p>
                  {active
                    ? 'Back up changes before regenerating code in CubeMX. Keep your logic inside USER CODE sections.'
                    : 'HAL lessons configure peripherals directly in C. Their Makefile projects have no generated .ioc.'}
                </p>
              </>
            )}
            <h3>Simulation scope</h3>
            <p>
              Blue Pill, 64 KiB flash, 20 KiB RAM. PinLab models selected GPIO, ADC1, USART1, TIM3,
              SysTick, SPI1, I²C1 and DMA1 behavior. USB, RTOS scheduling and arbitrary external devices
              are outside the model.
            </p>
            <p>
              Attach your sensors using Add sensor and check Wiring. Source breakpoints apply to main.c.
              Firmware mode supports instruction stepping and register inspection.
            </p>
          </>
        )}
        {tab === 2 && (
          <>
            <div className="hardwareCallout">
              <Usb size={22} />
              <div>
                <b>Program locally with ST-LINK</b>
                <p>
                  Your board connects to your computer. Download the image and programming helper here.
                </p>
              </div>
            </div>
            {board.digest && board.phase !== 'Error' ? (
              <>
                <div className="cubeDigest">
                  <strong>
                    {binary ? 'Imported image' : 'Current build'} · {board.size} bytes
                  </strong>
                  <small>SHA-256</small>
                  <code>{board.digest}</code>
                </div>
                <button
                  className="wide gold"
                  disabled={busy}
                  onClick={() => act(() => downloadKit(board.id))}
                >
                  <Download size={16} /> Download flash kit
                </button>
                <p>
                  The BIN and HEX contain the flash bytes loaded by this run.{' '}
                  {binary
                    ? 'The uploaded firmware supplies startup and drivers.'
                    : 'The simulator build uses Clang and the bundled startup. To use the exact CubeIDE build, import its ELF.'}
                </p>
              </>
            ) : (
              <p className="coachNote warn">
                {hal || binary
                  ? 'Run this program successfully to prepare its flash kit.'
                  : 'Open a HAL lesson, Cube project or firmware image first. The lab.h exercises depend on simulator services.'}
              </p>
            )}
            <h3>Before you write</h3>
            <ol>
              <li>
                Check your exact STM32F103C8, BOOT0 low and 3.3 V wiring. Back up existing flash. The
                image starts at 0x08000000 and can overwrite a bootloader.
              </li>
              <li>
                Wire SWDIO to PA13, SWCLK to PA14, common ground and the probe’s required voltage
                reference. Follow FLASHING.md in the ZIP.
              </li>
              <li>
                Install STM32CubeProgrammer on your computer. Open <code>bluepill.hex</code>, verify the
                address, then program and verify the device. Alternatively, use the included Python
                helper with the CLI installed.
              </li>
            </ol>
            <h3>Local file check</h3>
            <code className="snippet">python3 flash_bluepill.py bluepill.bin</code>
            <p>
              This checks the file without accessing hardware. The separate <code>--flash</code> option
              requests a write, verification and reset. Verify the device and wiring yourself before
              writing.
            </p>
          </>
        )}
        {tab !== 0 && feedback}
      </div>
    </dialog>
  )
}

export function FirmwareInfo({ project, frame }) {
  return (
    <div className="firmwareInfo">
      <Cpu size={24} />
      <h3>Firmware image</h3>
      <p>{project.originalName}</p>
      <dl>
        {[
          ['Flash size', project.size + ' bytes'],
          ['Base address', '0x08000000'],
          ['Stack pointer', hex(project.stack)],
          ['Reset vector', hex(project.reset)],
          ['Program counter', hex(frame?.registers?.pc)],
          ['Instruction', frame?.asm || '—'],
        ].map(([l, v]) => (
          <div key={l}>
            <dt>{l}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <p>
        Use Step to execute a Thumb instruction or Run to start the board. Open Registers for CPU state.
        Import the source ZIP to edit C.
      </p>
    </div>
  )
}
