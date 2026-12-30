// PinLab-generated CDT Makefile project and multi-file sample.

export const PROJECT = `<?xml version="1.0" encoding="UTF-8"?>
<projectDescription>
  <name>BluePill</name>
  <comment>STM32F103C8 Arm Cortex-M3</comment>
  <projects/>
  <buildSpec>
    <buildCommand>
      <name>org.eclipse.cdt.managedbuilder.core.genmakebuilder</name>
      <triggers>clean,full,incremental,</triggers>
      <arguments/>
    </buildCommand>
    <buildCommand>
      <name>org.eclipse.cdt.managedbuilder.core.ScannerConfigBuilder</name>
      <triggers>full,incremental,</triggers>
      <arguments/>
    </buildCommand>
  </buildSpec>
  <natures>
    <nature>org.eclipse.cdt.core.cnature</nature>
    <nature>org.eclipse.cdt.managedbuilder.core.managedBuildNature</nature>
    <nature>org.eclipse.cdt.managedbuilder.core.ScannerConfigNature</nature>
  </natures>
</projectDescription>
`

export const CPROJECT = `<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<?fileVersion 4.0.0?>
<cproject storage_type_id="org.eclipse.cdt.core.XmlProjectDescriptionStorage">
  <storageModule moduleId="org.eclipse.cdt.core.settings">
    <cconfiguration id="pinlab.bluepill.arm">
      <storageModule buildSystemId="org.eclipse.cdt.managedbuilder.core.configurationDataProvider"
                     id="pinlab.bluepill.arm" moduleId="org.eclipse.cdt.core.settings" name="Default">
        <externalSettings/>
        <extensions>
          <extension id="org.eclipse.cdt.core.ELF" point="org.eclipse.cdt.core.BinaryParser"/>
          <extension id="org.eclipse.cdt.core.GmakeErrorParser" point="org.eclipse.cdt.core.ErrorParser"/>
          <extension id="org.eclipse.cdt.core.GCCErrorParser" point="org.eclipse.cdt.core.ErrorParser"/>
          <extension id="org.eclipse.cdt.core.GLDErrorParser" point="org.eclipse.cdt.core.ErrorParser"/>
        </extensions>
      </storageModule>
      <storageModule moduleId="cdtBuildSystem" version="4.0.0">
        <configuration artifactName="bluepill" artifactExtension="elf" id="pinlab.bluepill.arm"
                       name="Default" parent="org.eclipse.cdt.build.core.prefbase.cfg">
          <folderInfo id="pinlab.bluepill.arm.root" name="/" resourcePath="">
            <toolChain id="pinlab.bluepill.tools" name="Cross GCC"
                       superClass="cdt.managedbuild.toolchain.gnu.cross.base">
              <option id="pinlab.bluepill.prefix" superClass="cdt.managedbuild.option.gnu.cross.prefix"
                      value="arm-none-eabi-" valueType="string"/>
              <targetPlatform archList="all" binaryParser="org.eclipse.cdt.core.ELF"
                              id="pinlab.bluepill.target" isAbstract="false" osList="all"
                              superClass="cdt.managedbuild.targetPlatform.gnu.cross"/>
              <builder arguments="" buildPath="\${workspace_loc:/BluePill}" cleanBuildTarget="clean"
                       command="make" id="pinlab.bluepill.make" incrementalBuildTarget="all"
                       managedBuildOn="false" name="GNU Make" superClass="cdt.managedbuild.builder.gnu.cross"/>
              <tool id="pinlab.bluepill.compiler" superClass="cdt.managedbuild.tool.gnu.cross.c.compiler">
                <option id="pinlab.bluepill.headers" superClass="gnu.c.compiler.option.include.paths"
                        valueType="includePath">
                  <listOptionValue builtIn="false" value="\${workspace_loc:/BluePill/Core/Inc}"/>
                  <listOptionValue builtIn="false" value="\${workspace_loc:/BluePill/Drivers/STM32F1xx_HAL_Driver/Inc}"/>
                  <listOptionValue builtIn="false" value="\${workspace_loc:/BluePill/Drivers/CMSIS/Include}"/>
                  <listOptionValue builtIn="false" value="\${workspace_loc:/BluePill/Drivers/CMSIS/Device/ST/STM32F1xx/Include}"/>
                </option>
                <option id="pinlab.bluepill.macros" superClass="gnu.c.compiler.option.preprocessor.def.symbols"
                        valueType="definedSymbols">
                  <listOptionValue builtIn="false" value="USE_HAL_DRIVER"/>
                  <listOptionValue builtIn="false" value="STM32F103xB"/>
                </option>
                <inputType id="pinlab.bluepill.c" superClass="cdt.managedbuild.tool.gnu.c.compiler.input"/>
              </tool>
            </toolChain>
          </folderInfo>
          <sourceEntries>
            <entry excluding="build" flags="VALUE_WORKSPACE_PATH|RESOLVED" kind="sourcePath" name=""/>
          </sourceEntries>
        </configuration>
      </storageModule>
    </cconfiguration>
  </storageModule>
  <storageModule moduleId="cdtBuildSystem" version="4.0.0">
    <project id="BluePill.pinlab" name="BluePill"/>
  </storageModule>
</cproject>
`

export const HOWTO = `# Open BluePill in STM32CubeIDE

1. Install GNU Make and GNU Arm Embedded. Ensure the IDE can find \`make\`,
   \`arm-none-eabi-gcc\`, \`arm-none-eabi-objcopy\`, \`arm-none-eabi-size\` and a
   shell supporting \`mkdir -p\`. Restart the IDE after changing PATH.
2. Select **File → Import → General → Existing Projects into Workspace**.
   Choose **Select archive file**, browse to this ZIP, check **BluePill** and
   finish. Use a fresh workspace if another BluePill project is already open.
3. Edit \`Core/Src/main.c\` and choose **Project → Build Project**. The CDT
   external builder runs \`make all\` from the directory containing Makefile.
   Check the console for errors. The debug image is \`build/bluepill.elf\`.
4. If your installation lacks the Cross GCC extension, extract the ZIP first.
   Import **C/C++ → Existing Code as Makefile Project** pointing at the
   extracted BluePill directory, or run \`make\` from its root.

The lessons initialize peripherals directly in C. There is no generated
CubeMX .ioc for this project. Regenerating code from another configuration
can replace your work. See README.md for wiring and FLASHING.md for hardware
instructions. Building this project does not program a connected board.
`

export const SAMPLE_MAIN = `#include "main.h"
#include "gpio.h"
#include "usart.h"

int main(void)
{
    HAL_Init();
    MX_GPIO_Init();
    MX_USART1_UART_Init();

    /* USER CODE BEGIN 2 */
    uint8_t on[] = "LED ON\\r\\n";
    uint8_t off[] = "LED OFF\\r\\n";
    /* USER CODE END 2 */

    while (1)
    {
        /* USER CODE BEGIN 3 */
        HAL_GPIO_TogglePin(LED_GPIO_Port, LED_Pin);
        if (HAL_GPIO_ReadPin(LED_GPIO_Port, LED_Pin) == GPIO_PIN_SET) {
            HAL_UART_Transmit(&huart1, on, sizeof on - 1, 100);
        } else {
            HAL_UART_Transmit(&huart1, off, sizeof off - 1, 100);
        }
        HAL_Delay(BLINK_PERIOD_MS);
    }
    /* USER CODE END 3 */
}
`

export const SAMPLE_FILES = {
  "Core/Inc/main.h": `#ifndef BLUEPILL_MAIN_H
#define BLUEPILL_MAIN_H
#include "stm32f1xx_hal.h"

#define LED_GPIO_Port GPIOB
#define LED_Pin GPIO_PIN_0

/* USER CODE BEGIN Private defines */
#define BLINK_PERIOD_MS 500U
/* USER CODE END Private defines */
#endif
`,
  "Core/Inc/gpio.h": `#ifndef BLUEPILL_GPIO_H
#define BLUEPILL_GPIO_H
#include "main.h"
void MX_GPIO_Init(void);
#endif
`,
  "Core/Src/gpio.c": `#include "gpio.h"

void MX_GPIO_Init(void)
{
    __HAL_RCC_GPIOB_CLK_ENABLE();
    HAL_GPIO_WritePin(LED_GPIO_Port, LED_Pin, GPIO_PIN_RESET);
    GPIO_InitTypeDef output = {
        .Pin = LED_Pin, .Mode = GPIO_MODE_OUTPUT_PP,
        .Pull = GPIO_NOPULL, .Speed = GPIO_SPEED_FREQ_LOW
    };
    HAL_GPIO_Init(LED_GPIO_Port, &output);
}
`,
  "Core/Inc/usart.h": `#ifndef BLUEPILL_USART_H
#define BLUEPILL_USART_H
#include "main.h"
extern UART_HandleTypeDef huart1;
void MX_USART1_UART_Init(void);
#endif
`,
  "Core/Src/usart.c": `#include "usart.h"

UART_HandleTypeDef huart1;

void MX_USART1_UART_Init(void)
{
    __HAL_RCC_GPIOA_CLK_ENABLE();
    __HAL_RCC_USART1_CLK_ENABLE();

    GPIO_InitTypeDef pin = {
        .Pin = GPIO_PIN_9, .Mode = GPIO_MODE_AF_PP,
        .Pull = GPIO_NOPULL, .Speed = GPIO_SPEED_FREQ_HIGH
    };
    HAL_GPIO_Init(GPIOA, &pin);     /* TX on PA9 */
    pin.Pin = GPIO_PIN_10;
    pin.Mode = GPIO_MODE_INPUT;
    HAL_GPIO_Init(GPIOA, &pin);     /* RX on PA10 */

    huart1.Instance = USART1;
    huart1.Init.BaudRate = 115200;
    huart1.Init.WordLength = UART_WORDLENGTH_8B;
    huart1.Init.StopBits = UART_STOPBITS_1;
    huart1.Init.Parity = UART_PARITY_NONE;
    huart1.Init.Mode = UART_MODE_TX_RX;
    huart1.Init.HwFlowCtl = UART_HWCONTROL_NONE;
    huart1.Init.OverSampling = UART_OVERSAMPLING_16;
    if (HAL_UART_Init(&huart1) != HAL_OK) {
        while (1) {}
    }
}
`,
  "reference/BluePill.ioc": `#MicroXplorer Configuration settings
File.Version=6
Mcu.CPN=STM32F103C8T6
Mcu.Family=STM32F1
Mcu.IP0=NVIC
Mcu.IP1=RCC
Mcu.IP2=SYS
Mcu.IP3=USART1
Mcu.IPNb=4
Mcu.Name=STM32F103C(8-B)Tx
Mcu.Package=LQFP48
Mcu.Pin0=PB0
Mcu.Pin1=PA9
Mcu.Pin2=PA10
Mcu.Pin3=VP_SYS_VS_Systick
Mcu.PinsNb=4
Mcu.UserName=STM32F103C8Tx
PA9.Mode=Asynchronous
PA9.Signal=USART1_TX
PA10.Mode=Asynchronous
PA10.Signal=USART1_RX
PB0.GPIOParameters=GPIO_Label
PB0.GPIO_Label=LED
PB0.Locked=true
PB0.Signal=GPIO_Output
ProjectManager.ProjectFileName=BluePill.ioc
ProjectManager.ProjectName=BluePill
ProjectManager.TargetToolchain=STM32CubeIDE
RCC.HCLKFreq_Value=8000000
RCC.IPParameters=HCLKFreq_Value,SYSCLKFreq_VALUE
RCC.SYSCLKFreq_VALUE=8000000
USART1.BaudRate=115200
USART1.IPParameters=VirtualMode,BaudRate
USART1.VirtualMode=VM_ASYNC
VP_SYS_VS_Systick.Mode=SysTick
VP_SYS_VS_Systick.Signal=SYS_VS_Systick
board=custom
`,
}
