# Build an STM32F103C8 image using GNU Arm Embedded and GNU Make.
# The build never writes to a physical device.
TARGET := bluepill
TOOLCHAIN ?= arm-none-eabi-
CC := $(TOOLCHAIN)gcc
OBJCOPY := $(TOOLCHAIN)objcopy
SIZE := $(TOOLCHAIN)size
DRIVER := Drivers/STM32F1xx_HAL_Driver
CMSIS := Drivers/CMSIS
DEVICE := $(CMSIS)/Device/ST/STM32F1xx
SOURCES := Core/Src/main.c Core/Src/startup.c Core/Src/memory.c \
           $(DEVICE)/Source/Templates/system_stm32f1xx.c $(wildcard $(DRIVER)/Src/*.c)
OBJECTS := $(SOURCES:%.c=build/%.o)
ARCH := -mcpu=cortex-m3 -mthumb -mfloat-abi=soft
CPPFLAGS := -DUSE_HAL_DRIVER -DSTM32F103xB -ICore/Inc -I$(DRIVER)/Inc \
            -I$(CMSIS)/Include -I$(DEVICE)/Include
CFLAGS := $(ARCH) -std=gnu11 -ffreestanding -fno-common -ffunction-sections \
          -fdata-sections -Os -g3 -Wall -Wextra -MMD -MP
LDFLAGS := $(ARCH) -nostdlib -TSTM32F103C8.ld -Wl,--gc-sections,-Map=build/$(TARGET).map

.PHONY: all clean
all: build/$(TARGET).elf build/$(TARGET).bin build/$(TARGET).hex
	$(SIZE) build/$(TARGET).elf

build/%.o: %.c
	@mkdir -p $(@D)
	$(CC) $(CPPFLAGS) $(CFLAGS) -c $< -o $@

build/$(TARGET).elf: $(OBJECTS) STM32F103C8.ld
	$(CC) $(LDFLAGS) $(OBJECTS) -lgcc -o $@

build/$(TARGET).bin: build/$(TARGET).elf
	$(OBJCOPY) -O binary $< $@

build/$(TARGET).hex: build/$(TARGET).elf
	$(OBJCOPY) -O ihex $< $@

clean:
	$(RM) -r build

-include $(OBJECTS:.o=.d)
