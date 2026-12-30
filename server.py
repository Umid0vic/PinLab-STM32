"""Private, single-process development server for the PinLab simulator."""
from dataclasses import dataclass, field
from pathlib import Path
from secrets import token_urlsafe
from threading import BoundedSemaphore, Lock
from time import monotonic
import base64
import logging
from hashlib import sha256
from struct import unpack_from
from typing import Annotated

from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, field_validator
from starlette.concurrency import run_in_threadpool

from engine import Machine, BuildError
from engine.board_project import READABLE, export_project
from engine.compiler import is_hal, uses_lab_header
from engine.cube import import_project, export_cube, sample_project
from engine.firmware import flash_bytes, flash_package, validate_image
from engine.peripherals import PINS

ROOT = Path(__file__).resolve().parent
app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
pool_lock = Lock()
builds = BoundedSemaphore(2)


@dataclass
class Session:
    machine: Machine
    image: bytes | None = None
    last: float = field(default_factory=monotonic)
    lock: Lock = field(default_factory=Lock)


pool: dict[str, Session] = {}


class Source(BaseModel):
    source: str = Field(min_length=1, max_length=131072)


class Project(BaseModel):
    source: str = Field(default='', max_length=131072)
    files: dict[str, str] | None = Field(default=None, max_length=64)
    image: str | None = Field(default=None, max_length=88000)


class Input(BaseModel):
    adc: int = Field(default=0, ge=0, le=4095)
    adc3: int = Field(default=0, ge=0, le=4095)
    button: bool = False
    motion: bool = False
    patches: dict[str, Annotated[int, Field(strict=True, ge=0, le=4095)]] | None = Field(
        default=None, max_length=len(PINS))
    distance: int = Field(default=0, ge=0, le=400)
    tmp102: float | None = Field(default=None, ge=-40, le=125)
    mcp3008: int | None = Field(default=None, ge=0, le=1023)
    rx: str = Field(default='', max_length=256)
    breakpoints: list[int] = Field(default_factory=list, max_length=128)

    @field_validator('patches')
    @classmethod
    def valid_pins(cls, patches):
        if patches is not None and not patches.keys() <= PINS.keys():
            raise ValueError('Use Blue Pill pins PA0–PA15, PB0–PB15 or PC13–PC15.')
        return patches


class Tick(BaseModel):
    ms: int = Field(ge=-1, le=500)
    inputs: Input


@app.middleware('http')
async def guard(request: Request, call_next):
    if request.url.path.startswith('/api/'):
        if request.headers.get('sec-fetch-site') == 'cross-site':
            return Response(status_code=403)
        if request.method == 'POST':
            limit, mime = {
                '/api/cube/import': (16 << 20, 'application/octet-stream'),
                '/api/cube/export': (19 << 20, 'application/octet-stream'),
                '/api/export': (1 << 20, 'application/json'),
                '/api/build': (3 << 20, 'application/json'),
            }.get(request.url.path, (131072, 'application/json'))
            if request.headers.get('content-type', '').lower().split(';')[0] != mime:
                return Response(status_code=415)
            size = request.headers.get('content-length', '')
            if not size.isdecimal() or len(size) > 8 or int(size) > limit:
                return Response(status_code=413)
    response = await call_next(request)
    response.headers['X-Content-Type-Options'] = 'nosniff'
    response.headers['Referrer-Policy'] = 'no-referrer'
    response.headers['Content-Security-Policy'] = (
        "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; "
        "object-src 'none'; base-uri 'self'; connect-src 'self'"
    )
    response.headers['Cache-Control'] = 'no-store' if '/assets/' not in request.url.path else 'public, max-age=31536000, immutable'
    return response


def session(key: str) -> Session:
    with pool_lock:
        current = pool.get(key)
        if not current:
            raise HTTPException(410, 'The board session expired. Run the program again.')
        current.last = monotonic()
        return current


@app.post('/api/build')
def build(body: Project):
    if not builds.acquire(blocking=False):
        raise HTTPException(429, 'Compiler busy. Try running again in a moment.')
    try:
        try:
            image = None
            if body.image is not None:
                if body.source or body.files:
                    raise ValueError('Select a firmware image or C source.')
                image = flash_bytes(base64.b64decode(body.image, validate=True), 'bin')
                machine = Machine.from_binary(image)
            else:
                if not body.source.strip():
                    raise ValueError('Write your main.c first.')
                machine = Machine(body.source) if body.files is None else Machine(body.source, files=body.files)
                if (body.files is not None or is_hal(body.source)) and not uses_lab_header(body.source):
                    image = flash_bytes(machine.elf, 'elf')
        except (BuildError, ValueError) as e:
            raise HTTPException(400, str(e)[:8000]) from None
        except Exception:
            logging.exception("Compiler failed")
            raise HTTPException(500, "Compiler failed. Check the server log and try again.") from None
        key = token_urlsafe(24)
        with pool_lock:
            for old in [k for k, s in pool.items() if monotonic() - s.last > 1800]:
                del pool[old]
            if len(pool) >= 12:
                del pool[min(pool, key=lambda k: pool[k].last)]
            pool[key] = Session(machine, image)
        return {'id': key, 'size': len(image or machine.elf), 'warnings': machine.warnings,
                'digest': sha256(image).hexdigest() if image else None}
    finally:
        builds.release()


@app.post('/api/board/{key}')
def tick(key: str, tick: Tick):
    current = session(key)
    with current.lock:
        try:
            return current.machine.tick(tick.ms, tick.inputs.model_dump())
        except Exception:
            logging.exception('Emulation stopped')
            raise HTTPException(400, 'Execution fault. Check your code, then restart the board.') from None


@app.delete('/api/board/{key}')
def release(key: str):
    with pool_lock:
        pool.pop(key, None)
    return Response(status_code=204)


@app.get('/api/firmware/{key}')
def download(key: str):
    elf = session(key).machine.elf
    if not elf:
        raise HTTPException(400, 'Imported firmware has no source build. Download the flash kit instead.')
    return Response(elf, media_type="application/octet-stream",
                    headers={"Content-Disposition": 'attachment; filename="pinlab.elf"'})


@app.post('/api/export')
def export(body: Source):
    try:
        data = export_project(body.source)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from None
    return Response(data, media_type="application/zip", headers={
        "Content-Disposition": 'attachment; filename="PinLab-BluePill-HAL.zip"'
    })


@app.post('/api/cube/import')
async def inspect_project(request: Request, kind: str):
    data = await request.body()
    try:
        if kind in ('elf', 'hex', 'bin'):
            image = flash_bytes(data, kind)
            sp, entry = validate_image(image)
            return {'projectType': kind.upper(), 'size': len(image), 'stack': sp, 'reset': entry,
                    'digest': sha256(image).hexdigest(), 'image': base64.b64encode(image).decode(),
                    'warnings': ['Firmware mode starts at reset. Use Registers to step instructions. '
                                 'C source and line breakpoints require a project ZIP.']}
        if kind not in ('zip', 'ioc'):
            raise ValueError('Import a project ZIP, .ioc configuration or .elf, .hex or .bin image.')
        return await run_in_threadpool(import_project, data)
    except ValueError as exc:
        raise HTTPException(400, str(exc)[:1024]) from None


def _cube_archive(data):
    # A length-prefixed UTF-8 metadata block followed by the optional original ZIP.
    if len(data) < 4:
        raise ValueError('Missing project data.')
    size, = unpack_from('<I', data)
    if size > 3 << 20 or size + 4 > len(data):
        raise ValueError('Invalid project size.')
    try:
        project = Project.model_validate_json(data[4:4+size])
    except ValueError:
        raise ValueError('Invalid source files in this project.') from None
    original = data[4+size:] or None
    if not project.source.strip() or project.image or uses_lab_header(project.source):
        raise ValueError('Choose a Cube project or HAL program with a main.c file.')
    return export_cube(project.source, project.files, original)


def _download(data, name):
    return Response(data, media_type='application/zip',
                    headers={'Content-Disposition': 'attachment; filename="' + name + '"'})


@app.post('/api/cube/export')
async def cube_export(request: Request):
    try:
        data = await run_in_threadpool(_cube_archive, await request.body())
        return _download(data, 'PinLab-CubeIDE.zip')
    except ValueError as exc:
        raise HTTPException(400, str(exc)[:1024]) from None


@app.get('/api/cube/example')
def demo():
    return _download(sample_project(), 'BluePill-demo.zip')


@app.get('/api/flash-kit/{key}')
def flash_kit(key: str):
    current = session(key)
    if not current.image:
        raise HTTPException(400, 'Only board firmware can be packaged. Choose a HAL lesson or Cube project.')
    return _download(flash_package(current.image), 'BluePill-flash.zip')


@app.get('/api/drivers/{name}')
def driver(name: str):
    if name not in READABLE:
        raise HTTPException(404, "Driver file unavailable.")
    return Response(READABLE[name].read_bytes(), media_type='text/plain')


@app.get('/api/lab.h')
def header():
    return Response((ROOT / 'engine' / 'lab.h').read_text(), media_type='text/plain')


app.mount('/', StaticFiles(directory=ROOT / 'web' / 'dist', html=True, check_dir=False))
