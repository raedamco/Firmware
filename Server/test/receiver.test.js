import test from 'node:test';
import assert from 'node:assert/strict';
import { createSocket } from 'node:dgram';
import { once } from 'node:events';
import {
  decodePacket,
  nextInterval,
  memorySink,
  receiverConfig,
  emulatorHost,
} from '../occupancy.js';
import { createReceiver } from '../UDP_Server.js';

const occupied = decodePacket(Buffer.from('04010000a00f0000', 'hex'));
const open = decodePacket(Buffer.from('04e02e', 'hex'));

test('ESP32 little-endian frame matches the C++ test vector', () => {
  assert.deepEqual(occupied, { sensorId: 260, echoUs: 4000, distanceCm: 68.6, occupied: true });
});

test('legacy three-byte frames decode the echo at offset one', () => {
  assert.deepEqual(open, { sensorId: 4, echoUs: 12000, distanceCm: 205.8, occupied: false });
});

test('zero echo, out-of-range and malformed datagrams cannot change occupancy', () => {
  for (const msg of [
    null,
    Buffer.alloc(0),
    Buffer.alloc(4),
    Buffer.alloc(3),
    Buffer.alloc(8, 255),
  ]) {
    assert.throws(() => decodePacket(msg), RangeError);
  }
  const boundary = Buffer.alloc(3);
  boundary.writeUInt16LE(5830, 1);
  assert.equal(decodePacket(boundary).occupied, true);
  boundary.writeUInt16LE(5831, 1);
  assert.equal(decodePacket(boundary).occupied, false);
});

test('merge matching observations for at most five minutes since the prior sample', () => {
  const at = new Date(0);
  const first = nextInterval(null, occupied, at);
  assert.equal(first.extend, false);
  assert.equal(first.data.Distance, 27.008);
  const next = nextInterval(first.data, occupied, new Date(300000));
  assert.equal(next.extend, true);
  assert.equal(next.data.Time.Start, at);
  assert.equal(nextInterval(first.data, open, new Date(1)).extend, false);
  assert.equal(nextInterval(first.data, occupied, new Date(300001)).extend, false);
  assert.equal(nextInterval(next.data, occupied, new Date(1)), null);
});

test('independent sensor intervals honor Firestore timestamps', async () => {
  const previous = { Occupied: true, Time: { Start: new Date(0), End: { toMillis: () => 1 } } };
  assert.equal(nextInterval(previous, occupied, new Date(5)).extend, true);
  const save = memorySink();
  assert.equal(await save(occupied, new Date(1000)), 'started');
  assert.equal(await save({ ...occupied, sensorId: 1 }, new Date(1100)), 'started');
  assert.equal(await save(occupied, new Date(1200)), 'extended');
  assert.equal(await save(occupied, new Date(1100)), 'stale');
});

test('configuration defaults to loopback and rejects nonlocal Firestore endpoints', () => {
  assert.deepEqual(receiverConfig({}), { host: '127.0.0.1', port: 15000 });
  for (const port of ['0', 'NaN', '1234x', '65536']) {
    assert.throws(() => receiverConfig({ UDP_PORT: port }), TypeError);
  }
  assert.throws(() => emulatorHost({}));
  assert.throws(() => emulatorHost({ FIRESTORE_EMULATOR_HOST: 'example.com:9999' }));
  assert.equal(emulatorHost({ FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080' }), '127.0.0.1:8080');
});

test(
  'real UDP input survives corrupt frames and sink errors, preserving order',
  { timeout: 5000 },
  async (t) => {
    const client = createSocket('udp4');
    const rows = [];
    const warnings = [];
    const received = Promise.withResolvers();
    let calls = 0;
    const receiver = createReceiver({
      async save(sample) {
        if (++calls === 1) throw new Error('Temporary sink error');
        if (calls === 2) await new Promise((resolve) => setTimeout(resolve, 10));
        return sample.echoUs;
      },
      report(row) {
        rows.push(row.result);
        if (rows.length === 2) received.resolve();
      },
      warn: (message) => warnings.push(message),
    });
    receiver.socket.bind(0, '127.0.0.1');
    await once(receiver.socket, 'listening');
    t.after(async () => {
      client.close();
      await receiver.close();
    });
    for (const hex of ['00', '04a00f', '04e02e', '04a00f']) {
      client.send(Buffer.from(hex, 'hex'), receiver.socket.address().port, '127.0.0.1');
    }
    await received.promise;
    assert.deepEqual(rows, [12000, 4000]);
    assert.equal(warnings.length, 2);
  },
);
