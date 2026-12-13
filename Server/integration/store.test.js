import { test } from 'node:test';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import assert from 'node:assert/strict';
import { emulatorDatabase, firestoreSink } from '../store.js';
import { decodePacket, DEMO_PROJECT, emulatorHost } from '../occupancy.js';
import { getAverageFloor, getHistoricalData } from '../Averaging.js';
import { copyData } from '../DataTransfer.js';

test('sensor mapping, atomic interval writes, occupancy summaries and fixture copies', async (t) => {
  const db = await emulatorDatabase();
  t.after(() => db.terminate());
  const save = firestoreSink(db);
  const sensors = db.collection('Sensors');
  const spot = db.doc('Companies/Lab/Data/Garage/L1/A');
  const occupied = decodePacket(Buffer.from('05010000a00f0000', 'hex'));
  const open = decodePacket(Buffer.from('05010000e02e0000', 'hex'));
  const now = Date.now() - 60000;
  const at = (offset) => new Date(now + offset);
  assert.equal(await save(occupied, at(0)), 'unknown sensor');
  await sensors.doc('261').set({ Company: 'Lab', Location: 'Garage', Floor: 'L1', SpotID: 'A' });
  assert.equal(await save(occupied, at(0)), 'unknown stall');
  await spot.set({ Occupancy: { reserved: true } });
  assert.equal(await save(occupied, at(0)), 'started');
  assert.equal(await save(occupied, at(1000)), 'extended');
  assert.equal(await save(open, at(3000)), 'started');
  assert.equal(await save(occupied, at(2000)), 'stale');
  const logs = await spot.collection('Data').orderBy('Time.End').get();
  assert.equal(logs.size, 2);
  assert.equal(logs.docs[0].get('Time.Start').toMillis(), now);
  assert.equal(logs.docs[0].get('Time.End').toMillis(), now + 1000);
  assert.equal(logs.docs[1].get('Occupied'), false);
  const latest = (await spot.get()).get('Occupancy');
  assert.equal(latest.Occupied, false);
  assert.equal(latest.reserved, true);
  const scope = { company: 'Lab', structure: 'Garage', floor: 'L1' };
  const summary = await getAverageFloor(db, scope, at(4000));
  assert.equal(summary.averageOccupancy, 50);
  assert.equal((await getHistoricalData(db, scope)).length, 1);

  const destination = db.doc('Backups/A');
  assert.deepEqual(await copyData(db, spot.path, destination.path), { applied: false, count: 3 });
  assert.equal((await destination.get()).exists, false);
  assert.deepEqual(await copyData(db, spot.path, destination.path, { apply: true }), {
    applied: true,
    count: 3,
  });
  await assert.rejects(copyData(db, spot.path, destination.path, { apply: true }));
  const copy = await destination.collection('Data').get();
  assert.equal(copy.size, 2);
  assert.deepEqual(copy.docs.map((row) => row.id).sort(), logs.docs.map((row) => row.id).sort());
  assert.deepEqual(await copyData(db, 'Backups', 'Copies', { apply: true }), {
    applied: true,
    count: 3,
  });
});

test('unauthenticated Firestore clients cannot read or write the fixture', async () => {
  const base = 'http://' + emulatorHost(process.env) + '/v1/projects/' + DEMO_PROJECT;
  const url = base + '/databases/(default)/documents/Sensors/261';
  assert.equal((await fetch(url)).status, 403);
  const write = await fetch(url, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ fields: {} }),
  });
  assert.equal(write.status, 403);
});

test('the local UDP replay persists three intervals and a battery update', async (t) => {
  const db = await emulatorDatabase();
  t.after(() => db.terminate());
  const { stdout } = await promisify(execFile)(
    process.execPath,
    ['demo.js', '--emulator', '--json'],
    {
      cwd: new URL('../', import.meta.url),
      timeout: 15000,
    },
  );
  const rows = stdout
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
  assert.deepEqual(
    rows.map((row) => row.result),
    ['started', 'started', 'extended', 'started'],
  );
  const garage = db.doc('Companies/Demo/Data/North');
  assert.equal((await garage.get()).get('Main Units.A.Battery Level'), 18);
  const spot = garage.collection('L1').doc('260');
  assert.equal((await spot.get()).get('Occupancy.Occupied'), false);
  assert.equal((await spot.collection('Data').get()).size, 3);
});

test('portable sensor failure and recovery preserve unknown in Firestore', async (t) => {
  const db = await emulatorDatabase();
  t.after(() => db.terminate());
  const save = firestoreSink(db);
  const spot = db.doc('Companies/Lab/Data/Garage/L2/B');
  await db.doc('Sensors/262').set({ Company: 'Lab', Location: 'Garage', Floor: 'L2', SpotID: 'B' });
  await spot.set({ Label: 'B' });
  const lost = decodePacket(Buffer.from('R1,262,LIGHT,UNKNOWN'));
  const open = decodePacket(Buffer.from('R1,262,LIGHT,OPEN'));
  assert.equal(await save(lost, new Date(1)), 'started');
  assert.equal((await spot.get()).get('Occupancy.Occupied'), null);
  assert.equal(await save(lost, new Date(2)), 'extended');
  assert.equal(await save(open, new Date(3)), 'started');
  assert.equal((await spot.get()).get('Occupancy.Occupied'), false);
  const logs = await spot.collection('Data').orderBy('Time.End').get();
  assert.equal(logs.size, 2);
  assert.equal(logs.docs[0].get('Source'), 'LIGHT');
  assert.equal(logs.docs[0].get('Distance'), null);
  assert.equal(logs.docs[0].get('Occupied'), null);
});
