import {
  Sun,
  Thermometer,
  CircleGauge,
  MousePointerClick,
  Radar,
  Ruler,
  ThermometerSun,
  SlidersHorizontal,
} from 'lucide-react'

export const catalog = {
  light: {
    name: 'Photoresistor',
    control: 'Light level',
    unit: '%',
    min: 0,
    max: 100,
    start: 32,
    icon: Sun,
    pin: 'PA0',
    lesson: 'light',
    detail: 'LDR divider · brighter gives a higher voltage',
  },
  temp: {
    name: 'TMP36',
    control: 'Temperature',
    unit: '°C',
    min: -40,
    max: 125,
    start: 24,
    icon: Thermometer,
    pin: 'PA0',
    lesson: 'temp',
    detail: 'Analog temperature · 500 mV + 10 mV/°C',
  },
  pot: {
    name: 'Potentiometer',
    control: 'Position',
    unit: '%',
    min: 0,
    max: 100,
    start: 50,
    icon: CircleGauge,
    pin: 'PA0',
    lesson: 'pot',
    detail: 'Variable voltage · 0 to 3.3 V',
  },
  button: {
    name: 'Push button',
    control: 'Push button',
    start: false,
    icon: MousePointerClick,
    pin: 'PA1',
    lesson: 'button',
    detail: 'Momentary digital input · active high',
  },
  motion: {
    name: 'PIR sensor',
    control: 'Motion',
    start: false,
    icon: Radar,
    pin: 'PA2',
    lesson: 'motion',
    detail: 'Motion detector · high when occupied',
  },
  tmp102: {
    name: 'TMP102',
    control: 'Temperature',
    unit: '°C',
    min: -40,
    max: 125,
    step: 0.0625,
    start: 22.5,
    icon: ThermometerSun,
    pin: 'PB6 / PB7',
    lesson: 'hal-i2c',
    detail: 'I²C1 · digital temperature at address 0x48',
  },
  mcp3008: {
    name: 'MCP3008',
    control: 'Channel 0',
    unit: ' counts',
    min: 0,
    max: 1023,
    start: 512,
    icon: SlidersHorizontal,
    pin: 'PA4–PA7',
    lesson: 'hal-spi',
    detail: 'SPI1 · 10-bit ADC with a potentiometer on CH0',
  },
  distance: {
    name: 'HC-SR04',
    control: 'Distance',
    unit: ' cm',
    min: 2,
    max: 400,
    start: 80,
    icon: Ruler,
    pin: 'PB6 / PB7',
    lesson: 'distance',
    detail: 'Ultrasonic range · trigger and echo',
  },
}
export function attach(kind, pin = catalog[kind].pin) {
  return { kind, pin, value: catalog[kind].start }
}
export function freePin(sensors, kind) {
  const preferred = catalog[kind].pin
  if (sensors.some((s) => s.kind === kind)) return null
  return !sensors.some((s) => s.pin === preferred)
    ? preferred
    : preferred === 'PA0' && !sensors.some((s) => s.pin === 'PA3')
      ? 'PA3'
      : null
}
export function volts({ kind, value }) {
  return kind === 'temp' ? 0.5 + value * 0.01 : value * 0.033
}
export function adc(s) {
  return Math.round((volts(s) * 4095) / 3.3)
}
export function inputs(sensors) {
  const result = { adc: 0, adc3: 0, button: false, motion: false, distance: 0 }
  for (const s of sensors) {
    if (s.pin === 'PA0') result.adc = adc(s)
    else if (s.pin === 'PA3') result.adc3 = adc(s)
    else result[s.kind] = s.value
  }
  return result
}
export function formatTime(ms = 0, precision = false) {
  const seconds = Math.floor(ms / 1000)
  const str = [Math.floor(seconds / 60), seconds % 60].map((n) => String(n).padStart(2, '0')).join(':')
  return str + (precision ? '.' + String(Math.floor(ms % 1000)).padStart(3, '0') : '')
}
export function hex(value) {
  return value == null ? '—' : '0x' + (value >>> 0).toString(16).padStart(8, '0').toUpperCase()
}
export function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
