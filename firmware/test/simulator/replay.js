// Run the Arduino CLI's ATmega328P images with virtual GPIO, ADC and UART.
// The sketch exercises Arduino's real digitalRead, pulseIn and analogRead.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CPU,
  AVRTimer,
  AVRUSART,
  AVRIOPort,
  AVRADC,
  avrInstruction,
  timer0Config,
  usart0Config,
  portDConfig,
  adcConfig,
} from 'avr8js';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const clock = 16000000;

function compile(sketch) {
  const folder = mkdtempSync(join(tmpdir(), 'raedam-uno-'));
  try {
    execFileSync(
      'arduino-cli',
      [
        'compile',
        '--fqbn',
        'arduino:avr:uno',
        '--library',
        root,
        '--jobs',
        '3',
        '--output-dir',
        folder,
        join(root, 'examples', sketch),
      ],
      { stdio: 'inherit' },
    );
    const hex = readFileSync(join(folder, sketch + '.ino.hex'), 'utf8');
    const program = new Uint8Array(32768);
    for (const line of hex.trim().split(/\r?\n/)) {
      assert.ok(line.startsWith(':'));
      const record = Buffer.from(line.slice(1), 'hex');
      assert.equal(record.reduce((sum, byte) => sum + byte, 0) & 255, 0, 'HEX checksum');
      if (record[3] === 1) break;
      assert.equal(record[3], 0, 'Uno HEX record type');
      program.set(record.subarray(4, 4 + record[0]), record.readUInt16BE(1));
    }
    return new Uint16Array(program.buffer);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

function simulate(sketch, expected, source) {
  const cpu = new CPU(compile(sketch));
  new AVRTimer(cpu, timer0Config);
  const port = new AVRIOPort(cpu, portDConfig);
  const adc = new AVRADC(cpu, adcConfig);
  const serial = new AVRUSART(cpu, usart0Config, clock);
  const received = [];
  function input(parked) {
    port.setPin(2, !parked);
    adc.channelValues[0] = parked ? 1.5 : 3.9;
  }
  input(false);
  let triggers = 0;
  port.addListener((value, previous) => {
    if (previous & 16 && !(value & 16)) {
      const width = [12000, 4000, 0][Math.floor(triggers++ / 3)];
      if (width) {
        cpu.addClockEvent(() => port.setPin(5, true), 16 * 100);
        cpu.addClockEvent(() => port.setPin(5, false), 16 * (100 + width));
      }
    }
  });
  serial.onLineTransmit = (line) => {
    received.push(line.trim());
    if (received.length === 3) input(true);
    if (received.length === 6) input(false);
  };
  while (received.length < expected.length && cpu.cycles < clock * 3) {
    avrInstruction(cpu);
    cpu.tick();
  }
  const wanted = source ? expected.map((state) => 'R1,260,' + source + ',' + state) : expected;
  assert.deepEqual(received, wanted, sketch);
  console.log(sketch, 'passed', received.length, 'UART observations');
}

const U = 'UNKNOWN',
  O = 'OPEN',
  P = 'OCCUPIED';
simulate(
  'Replay',
  [U, U, O, O, O, P, P, P, P, U, U, U, O].map((s, i) => i + ' ' + s).concat('DONE'),
);
simulate('LightSensor', [U, U, O, O, O, P, P, P, O], 'LIGHT');
simulate('DigitalPresence', [U, U, O, O, O, P, P, P, O], 'DIGITAL');
simulate('Ultrasonic', [U, U, O, O, O, P, P, P, U], 'ECHO');
simulate('DualSensor', [U, U, O, O, O, P, P, P, U], 'DUAL');
