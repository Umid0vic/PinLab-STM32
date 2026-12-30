"""Local API routes for a dedicated browser worker. No HTTP server is required."""
import base64
import json
from hashlib import sha256
from struct import unpack_from
from time import monotonic
from secrets import token_urlsafe

from engine import Machine, BuildError
from engine.board_project import READABLE, export_project
from engine.compiler import HERE, is_hal, uses_lab_header, validate_project
from engine.cube import import_project, export_cube, sample_project
from engine.firmware import flash_bytes, flash_package, validate_image

sessions = {}


def json_response(data, status=200):
    return status, 'application/json', json.dumps(data).encode()


def binary_response(data, mime='application/octet-stream'):
    return 200, mime, data


def release(key):
    session = sessions.pop(key, None)
    if session is not None:
        session[0].cpu.close()


def current(key):
    if key not in sessions:
        raise KeyError('The board session expired. Run the program again.')
    machine, image, _ = sessions[key]
    sessions[key] = (machine, image, monotonic())
    return machine, image


def prepare_build(data):
    body = json.loads(bytes(data))
    if body.get('image') is not None:
        if body.get('source') or body.get('files'):
            raise ValueError('Select a firmware image or C source.')
        return None
    source = body.get('source', '')
    files = body.get('files')
    if not source.strip():
        raise ValueError('Write your main.c first.')
    validate_project(source, files)
    if (files is not None or is_hal(source)) and any(uses_lab_header(text) for text in [source, *(files or {}).values()]):
        raise ValueError('Choose either STM32 HAL or lab.h.')
    return json.dumps({'source': source, 'files': files})


def build(data, compiled, warnings):
    body = json.loads(data)
    image = None
    if body.get('image') is not None:
        image = flash_bytes(base64.b64decode(body['image'], validate=True), 'bin')
        machine = Machine.from_binary(image)
    else:
        machine = Machine.from_elf(compiled, warnings)
        if (body.get('files') is not None or is_hal(body['source'])) and not uses_lab_header(body['source']):
            image = flash_bytes(machine.elf, 'elf')
    now = monotonic()
    for key in list(sessions):
        if now - sessions[key][2] > 1800:
            release(key)
    if len(sessions) >= 12:
        release(min(sessions, key=lambda key: sessions[key][2]))
    key = token_urlsafe(24)
    sessions[key] = (machine, image, now)
    return json_response({'id': key, 'size': len(image or machine.elf), 'warnings': machine.warnings,
                          'digest': sha256(image).hexdigest() if image else None})


def cube_import(data, kind):
    if kind in ('elf', 'hex', 'bin'):
        image = flash_bytes(data, kind)
        sp, entry = validate_image(image)
        return json_response({'projectType': kind.upper(), 'size': len(image), 'stack': sp, 'reset': entry,
                              'digest': sha256(image).hexdigest(), 'image': base64.b64encode(image).decode(),
                              'warnings': ['Firmware mode starts at reset. Use Registers to step instructions.']})
    if kind not in ('zip', 'ioc'):
        raise ValueError('Import a project ZIP, .ioc configuration or .elf, .hex or .bin image.')
    return json_response(import_project(data))


def cube_export(data):
    if len(data) < 4:
        raise ValueError('Missing project data.')
    size, = unpack_from('<I', data)
    if size > 3 << 20 or size + 4 > len(data):
        raise ValueError('Invalid project size.')
    body = json.loads(data[4:4+size])
    source, files = body.get('source', ''), body.get('files')
    validate_project(source, files)
    if not source.strip() or body.get('image') or uses_lab_header(source):
        raise ValueError('Choose a Cube project or HAL program with a main.c file.')
    return binary_response(export_cube(source, files, data[4+size:] or None), 'application/zip')


def dispatch(path, method, data, compiled=None, warnings=''):
    data = bytes(data)
    try:
        if path == '/api/build' and method == 'POST':
            prepare_build(data)
            return build(data, bytes(compiled) if compiled is not None else None, warnings)
        if path.startswith('/api/board/'):
            key = path.rsplit('/', 1)[-1]
            if method == 'DELETE':
                release(key)
                return 204, 'text/plain', b''
            if method == 'POST':
                request = json.loads(data)
                ms = request['ms']
                if type(ms) is not int or not -1 <= ms <= 500:
                    raise ValueError('Invalid simulator step.')
                machine, _ = current(key)
                return json_response(machine.tick(ms, request['inputs']))
        if method == 'GET':
            if path == '/api/lab.h':
                return binary_response((HERE / 'lab.h').read_bytes(), 'text/plain')
            if path.startswith('/api/drivers/'):
                name = path.split('/')[-1]
                if name in READABLE:
                    return binary_response(READABLE[name].read_bytes(), 'text/plain')
            if path.startswith('/api/firmware/'):
                machine, _ = current(path.rsplit('/', 1)[-1])
                if not machine.elf:
                    raise ValueError('Imported firmware has no source build.')
                return binary_response(machine.elf)
            if path.startswith('/api/flash-kit/'):
                _, image = current(path.rsplit('/', 1)[-1])
                if not image:
                    raise ValueError('Only board firmware can be packaged.')
                return binary_response(flash_package(image), 'application/zip')
            if path == '/api/cube/example':
                return binary_response(sample_project(), 'application/zip')
        if method == 'POST':
            if path.startswith('/api/cube/import?kind='):
                return cube_import(data, path.split('=', 1)[1])
            if path == '/api/cube/export':
                return cube_export(data)
            if path == '/api/export':
                return binary_response(export_project(json.loads(data)['source']), 'application/zip')
        return json_response({'detail': 'Unknown simulator request.'}, 404)
    except KeyError as exc:
        return json_response({'detail': str(exc)}, 410)
    except (BuildError, ValueError, TypeError) as exc:
        return json_response({'detail': str(exc)[:8000]}, 400)
