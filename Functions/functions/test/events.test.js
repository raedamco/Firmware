const test = require('node:test');
const assert = require('node:assert/strict');
const { batteryChanges, occupancyChange } = require('../events');
const functions = require('../index');

test('both Firebase v2 triggers load without credentials', () => {
  assert.equal(typeof functions.occupancyChangeNotify.run, 'function');
  assert.equal(typeof functions.batteryLevelNotify.run, 'function');
});

test('log only changed valid battery readings, including an empty battery', () => {
  const level = (n) => ({ 'Battery Level': n });
  const before = { 'Main Units': { A: level(18), B: level(95) } };
  const after = {
    'Main Units': {
      A: level(0),
      B: level(95),
      C: null,
      D: level(-1),
      E: level('10'),
      F: level(101),
      G: level(100),
    },
  };
  assert.deepEqual(batteryChanges(before, after), [
    { unit: 'A', level: 0 },
    { unit: 'G', level: 100 },
  ]);
  assert.deepEqual(batteryChanges(undefined, null), []);
});

test('creation, exit and repeat reports produce correct statuses', () => {
  assert.equal(occupancyChange(null, { Occupied: false }), false);
  assert.equal(occupancyChange({ Occupied: true }, { Occupied: false }), false);
  assert.equal(occupancyChange({ Occupied: true }, { Occupied: true }), null);
  assert.equal(occupancyChange({}, { Occupied: 'false' }), null);
  assert.equal(occupancyChange({ Occupied: true }, undefined), null);
});

test('actual trigger handlers process updates without logging unrelated fields', async (t) => {
  const logger = require('firebase-functions/logger');
  const warn = t.mock.method(logger, 'warn', () => {});
  const info = t.mock.method(logger, 'info', () => {});
  const event = (before, after) => ({
    params: { structure: 'demo' },
    data: { before: { data: () => before }, after: { data: () => after } },
  });
  await functions.batteryLevelNotify.run(
    event(
      {},
      {
        'Main Units': {
          A: { 'Battery Level': 19 },
          B: { 'Battery Level': 20 },
        },
      },
    ),
  );
  assert.equal(warn.mock.callCount(), 1);
  assert.equal(info.mock.callCount(), 1);
  await functions.occupancyChangeNotify.run(event(undefined, { Occupied: false, unrelated: true }));
  assert.deepEqual(info.mock.calls[1].arguments[1], { structure: 'demo', occupied: false });
});

test('unknown intervals log one sensor warning, never an open observation', async (t) => {
  const logger = require('firebase-functions/logger');
  const warn = t.mock.method(logger, 'warn', () => {});
  const info = t.mock.method(logger, 'info', () => {});
  for (const previous of [undefined, { Occupied: null }]) {
    await functions.occupancyChangeNotify.run({
      params: { spotId: '260' },
      data: { before: { data: () => previous }, after: { data: () => ({ Occupied: null }) } },
    });
  }
  assert.equal(warn.mock.callCount(), 1);
  assert.equal(info.mock.callCount(), 0);
});
