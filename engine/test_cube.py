"""Archive, metadata and real Cortex-M3 execution tests for CubeIDE import/export."""
from io import BytesIO
import stat
import unittest
from unittest.mock import patch
from xml.etree import ElementTree
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

from engine import Machine
from engine.cube import export_cube, import_project, sample_project


MAIN = '#include "main.h"\nint main(void) { HAL_Init(); for (;;) {} }\n'
IOC = b'''#MicroXplorer Configuration settings
File.Version=6
Mcu.CPN=STM32F103C8T6
Mcu.Family=STM32F1
Mcu.Name=STM32F103C(8-B)Tx
Mcu.UserName=STM32F103C8Tx
PA0-WKUP.Signal=ADCx_IN0
PC13-TAMPER-RTC.GPIO_Label=STATUS
PC13-TAMPER-RTC.Signal=GPIO_Output
PB7.Signal=I2C1_SDA
ProjectManager.ProjectName=My sketch
VP_SYS_VS_Systick.Signal=SYS_VS_Systick
'''


def archive(items):
    output = BytesIO()
    with ZipFile(output, 'w', compression=ZIP_DEFLATED) as z:
        for path, data in items.items():
            z.writestr(path, data)
    return output.getvalue()


class CubeProjectTests(unittest.TestCase):
    def test_standalone_configuration_and_pins(self):
        for raw in [IOC, archive({'My sketch.ioc': IOC})]:
            p = import_project(raw)
            self.assertEqual(p['mcu'], 'STM32F103C8T6')
            self.assertEqual(p['ioc'], IOC.decode())
            self.assertEqual(p['name'], 'My sketch')
            self.assertEqual(p['source'], '')
            self.assertEqual(p['files'], {})
            self.assertEqual(p['pins'], {'PA0': 'ADCx_IN0', 'PC13': 'GPIO_Output', 'PB7': 'I2C1_SDA'})
            self.assertEqual(p['labels'], {'PC13': 'STATUS'})
            self.assertTrue(p['warnings'])

    def test_keep_project_and_overlay_only_edited_sources(self):
        root = 'Download/My sketch/'
        crlf = b'\xef\xbb\xbf' + MAIN.replace('\n', '\r\n').encode()
        files = {
            'Core/Src/main.c': crlf,
            'Core/Src/gpio.c': b'#include "gpio.h"\n',
            'Core/Inc/gpio.h': b'void MX_GPIO_Init(void);\n',
            'Core/Inc/main.h': b'#include "stm32f1xx_hal.h"\r\n',
            'Core/Src/stm32f1xx_hal_msp.c': b'void HAL_MspInit(void) {}',
            'Core/Src/stm32f1xx_it.c': b'#include "main.h"',
            'Core/Inc/stm32f1xx_it.h': b'void SysTick_Handler(void);',
            'Core/Inc/stm32f1xx_hal_conf.h': b'#error use the bundled HAL',
            'Core/Src/system_stm32f1xx.c': b'#error use the bundled CMSIS',
            'Core/Src/syscalls.c': b'#error skip',
            'Core/Src/sysmem.c': b'#error skip',
            'Core/Startup/startup_stm32f103c8tx.s': b'startup',
            'STM32F103C8TX_FLASH.ld': b'custom linker file',
            'Drivers/HAL/Src/foo.c': b'#error vendor',
            'Drivers/CMSIS/Include/stm32f1xx.h': b'device headers',
            'Middlewares/Third_party/foo.c': b'#error middleware',
            '.project': b'<projectDescription><name>My sketch</name></projectDescription>',
            '.cproject': b'<cproject/>',
            '.settings/project.prefs': b'key=value\n',
            'My sketch.ioc': IOC,
            'README.md': b'Notes',
            'Makefile': b'all:\n\t@false\n',
        }
        generated = {'Debug/app.elf': b'ELF', 'Release/objects.list': b'a.o', 'build/a.o': b'OBJ'}
        original = archive({root + k: v for k, v in {**files, **generated}.items()})
        p = import_project(original)
        self.assertEqual(p['projectType'], 'CubeIDE')
        self.assertEqual(p['source'], MAIN)
        self.assertEqual(p['main'], 'Core/Src/main.c')
        self.assertEqual(set(p['files']), {'Core/Inc/main.h', 'Core/Src/gpio.c', 'Core/Inc/gpio.h',
                                           'Core/Src/stm32f1xx_it.c', 'Core/Inc/stm32f1xx_it.h',
                                           'Core/Src/stm32f1xx_hal_msp.c'})
        new_header = '#define CHANGED 1\n'
        blob = export_cube(MAIN, {'Core/Inc/main.h': new_header}, original)
        with ZipFile(BytesIO(blob)) as out:
            self.assertEqual(set(out.namelist()), {root + name for name in files})
            for name, value in files.items():
                expected = b'#define CHANGED 1\r\n' if name == 'Core/Inc/main.h' else value
                self.assertEqual(out.read(root + name), expected)
        edited = MAIN.replace('HAL_Init();', 'HAL_Init(); HAL_Delay(200);')
        changed = export_cube(edited, p['files'], original)
        self.assertEqual(import_project(changed)['source'], edited)
        with ZipFile(BytesIO(changed)) as z:
            self.assertTrue(z.read(root + p['main']).startswith(b'\xef\xbb\xbf'))
        with self.assertRaises(ValueError):
            export_cube(MAIN, {'Core/Src/untracked.c': ''}, original)
        with self.assertRaises(ValueError):
            export_cube(MAIN, {'../main.c': ''}, original)

    def test_legacy_src_inc_and_missing_target(self):
        blob = archive({'Archive/Src/main.c': MAIN, 'Archive/Inc/main.h': '#pragma once'})
        p = import_project(blob)
        self.assertEqual(p['main'], 'Src/main.c')
        self.assertEqual(p['files'], {'Inc/main.h': '#pragma once'})
        self.assertTrue(p['warnings'])
        self.assertEqual(import_project(export_cube(MAIN, original=blob)), p)

    def test_lesson_export_has_cdt_makefile_and_flash_guide(self):
        blob = export_cube(MAIN)
        with ZipFile(BytesIO(blob)) as out:
            root = ElementTree.fromstring(out.read('BluePill/.project'))
            self.assertEqual(root.findtext('name'), 'BluePill')
            cdt = ElementTree.fromstring(out.read('BluePill/.cproject'))
            builder = cdt.find('.//builder')
            self.assertEqual(builder.get('command'), 'make')
            self.assertEqual(builder.get('managedBuildOn'), 'false')
            for path in ('Core/Src/startup.c', 'STM32F103C8.ld', 'Makefile', 'CUBEIDE.md',
                         'Drivers/STM32F1xx_HAL_Driver/Src/stm32f1xx_hal_gpio.c',
                         'flash_bluepill.py', 'FLASHING.md'):
                self.assertTrue(out.read('BluePill/' + path))
        self.assertEqual(import_project(blob)['source'], MAIN)
        with self.assertRaises(ValueError):
            export_cube('#include "lab.h"\nint main(void) {}')

    def test_sample_compiles_and_header_edit_survives_round_trip(self):
        blob = sample_project()
        project = import_project(blob)
        self.assertEqual(project['pins']['PB0'], 'GPIO_Output')
        self.assertEqual(project['pins']['PA9'], 'USART1_TX')
        with ZipFile(BytesIO(blob)) as z:
            makefile = z.read('BluePill/Makefile').decode()
            for name in project['files']:
                if name.endswith('.c'):
                    self.assertIn(name, makefile)
        for period in (500, 100):
            files = project['files'].copy()
            files['Core/Inc/main.h'] = files['Core/Inc/main.h'].replace('500U', f'{period}U')
            edited = import_project(export_cube(project['source'], files, blob))
            machine = Machine(edited['source'], edited['files'])
            for ms, led, message in [(20, 1, 'LED ON'), (period, 0, 'LED OFF'), (period, 1, 'LED ON')]:
                frame = machine.tick(ms, {})
                self.assertFalse(frame['error'])
                self.assertEqual(frame['pins']['PB0'], led)
                self.assertIn(message, frame['serial'])

    def test_malformed_ambiguous_and_incompatible(self):
        other = b'Mcu.CPN=STM32F411CEU6\n'
        self.assertTrue(import_project(other)['warnings'])
        for bad in (b'', b'PK\x03\x04', b'not a project', archive({'doc.md': 'notes'}),
                    archive({'main.c': 'x', 'Test.ioc': other}),
                    archive({'main.c': 'x', 'testA.ioc': IOC, 'testB.ioc': IOC}),
                    archive({'a/main.c': MAIN, 'b/main.c': MAIN}),
                    archive({'main.c': '\x00'}), archive({'main.c': b'\xff'})):
            with self.assertRaises(ValueError):
                import_project(bad)

    def test_safety_and_resource_bounds(self):
        link = ZipInfo('alias')
        link.external_attr = (stat.S_IFLNK | 0o777) << 16
        for path in ('../outside', '/absolute', 'folder/../main.c', './file.c', 'C:/project',
                     'a\\b.c', 'foo//bar', 'NUL.txt', 'MAIN.C', 'main.c/other', link):
            with self.subTest(path=path), self.assertRaises(ValueError):
                import_project(archive({'main.c': MAIN, path: 'file'}))
        for declaration in ['<!DOCTYPE x>', '<!ENTITY y "a">']:
            with self.assertRaises(ValueError):
                import_project(archive({'main.c': MAIN, '.project': declaration.encode('utf-16')}))
        for limit in ('MAX_UPLOAD', 'MAX_EXPANDED', 'MAX_MEMBERS'):
            with patch('engine.cube.' + limit, 1), self.assertRaises(ValueError):
                import_project(archive({'main.c': MAIN, 'notes.txt': 'abc'}))
        for excess in ({f'Core/Src/f{i}.c': 'x' for i in range(24)},
                       {f'Core/Inc/f{i}.h': 'x' for i in range(64)},
                       {'Core/Inc/large.h': 'x' * 131073},
                       {f'Core/Inc/f{i}.h': 'x' * 131072 for i in range(4)}):
            with self.assertRaises(ValueError):
                import_project(archive({'main.c': MAIN, **excess}))


if __name__ == '__main__':
    unittest.main()
