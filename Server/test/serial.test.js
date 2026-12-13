import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { Readable } from 'node:stream';
import { decodeLine, decodePacket, memorySink, nextInterval } from '../occupancy.js';
import { bridge, streamMonitor } from '../serial.js';
import { createReceiver } from '../UDP_Server.js';
import { summarize } from '../Averaging.js';

test('portable frames preserve unknown and reject malformed states and identifiers', () => {
  for (const source of ['LIGHT', 'DIGITAL', 'DUAL', 'TOF', 'ECHO', 'ANALOG']) {
    const id = 4294967295;
    assert.deepEqual(decodePacket(Buffer.from('R1,' + id + ',' + source + ',UNKNOWN')), {
      sensorId: id,
      source,
      occupied: null,
    });
  }
  for (const line of [
    'R1,00,TOF,OPEN',
    'R1,4294967296,LIGHT,OPEN',
    'R1,1,GPS,OPEN',
    'R1,1,LIGHT,1',
    'R1,1,TOF,OPEN\n',
    'R1,,TOF,OPEN',
  ]) {
    assert.throws(() => decodeLine(line), RangeError);
  }
});

test('unknown samples never invent distances or count as available in floor reports', () => {
  const open = decodeLine('R1,1,LIGHT,OPEN');
  const unknown = decodeLine('R1,1,LIGHT,UNKNOWN');
  const first = nextInterval(null, open, new Date(1));
  const second = nextInterval(first.data, unknown, new Date(2));
  assert.equal(second.data.Distance, null);
  assert.equal(second.data.Occupied, null);
  assert.equal(second.extend, false);
  assert.equal(summarize([[second.data]], new Date(3)).averageOccupancy, null);
  assert.equal(nextInterval(second.data, unknown, new Date(3)).extend, true);
  assert.equal(nextInterval(first.data, { ...open, source: 'TOF' }, new Date(2)).extend, false);
});

test('serial bridge suppresses repeats and expires stale sensors before resuming', () => {
  let time = 0;
  const lines = [];
  const monitor = streamMonitor(
    (line) => lines.push(line),
    () => time,
  );
  const occupied = 'R1,260,LIGHT,OCCUPIED';
  const lost = 'R1,260,LIGHT,UNKNOWN';
  for (; time <= 30000; time += 1000) monitor.receive(occupied);
  assert.deepEqual(lines, [occupied, occupied]);
  assert.throws(() => monitor.receive('R1,77,LIGHT,OPEN'));
  time = 34999;
  monitor.check();
  assert.equal(lines.length, 2);
  time = 35000;
  monitor.receive(occupied);
  monitor.disconnect();
  monitor.disconnect();
  assert.deepEqual(lines, [occupied, occupied, lost, occupied, lost]);
});

test(
  'portable serial stream reaches the actual receiver over loopback',
  { timeout: 5000 },
  async (t) => {
    const observed = [];
    const done = Promise.withResolvers();
    const receiver = createReceiver({
      report(row) {
        observed.push(row.occupied);
        if (observed.length === 3) done.resolve();
      },
    });
    receiver.socket.bind(0, '127.0.0.1');
    await once(receiver.socket, 'listening');
    t.after(() => receiver.close());
    await bridge(
      Readable.from(['R1,260,LIGHT,OPEN\r\nR1,260,LIGHT,OCCUPIED\n']),
      receiver.socket.address().port,
    );
    await done.promise;
    assert.deepEqual(observed, [false, true, null]);
  },
);

test('memory mode retains a bounded number of sensors', async () => {
  const save = memorySink(1);
  const reading = decodeLine('R1,1,TOF,OPEN');
  assert.equal(await save(reading, new Date(1)), 'started');
  assert.equal(await save({ ...reading, sensorId: 2 }, new Date(2)), 'started');
  assert.equal(await save(reading, new Date(3)), 'started');
});
