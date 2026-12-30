"""Create the browser Python archive from public PinLab source and pyelftools."""
from pathlib import Path
import subprocess
import sys
import tempfile
from zipfile import ZipFile, ZIP_DEFLATED

root = Path(__file__).resolve().parents[2]
out = Path(sys.argv[1]).resolve()
out.mkdir(parents=True, exist_ok=True)
with tempfile.TemporaryDirectory() as temp:
    subprocess.run([sys.executable, '-m', 'pip', 'download', '--no-deps', '--only-binary=:all:',
                    '--dest', temp, 'pyelftools==0.33'], check=True)
    wheel = next(Path(temp).glob('*.whl'))
    with ZipFile(out / 'engine.zip', 'w', compression=ZIP_DEFLATED) as archive:
        for path in sorted((root / 'engine').rglob('*')):
            if path.is_file() and not path.is_relative_to(root / 'engine' / 'blood') and not any(part in ('__pycache__', 'build') for part in path.parts) and not path.name.startswith('test_'):
                archive.write(path, path.relative_to(root))
        archive.write(Path(__file__).with_name('api.py'), 'browser_api.py')
        with ZipFile(wheel) as source:
            for name in source.namelist():
                if not name.endswith('/'):
                    archive.writestr(name, source.read(name))
