import test from 'node:test';
import assert from 'node:assert/strict';
import { summarize, calculateTrends } from '../Averaging.js';
import { validatePaths } from '../DataTransfer.js';
import DataHolder from '../dataHolder.js';

const sample = (occupied, time) => ({
  Occupied: occupied,
  Time: { End: { toMillis: () => time } },
});

test('hourly report distinguishes unobserved from open stalls', () => {
  const now = new Date(3600000);
  const stats = summarize(
    [
      [sample(true, 12), sample(false, 13)],
      [sample(true, 1), sample(true, 2), sample(true, 3)],
      [sample(false, 0), sample(false, 3600001), sample('true', 100)],
      [],
    ],
    now,
  );
  assert.equal(stats.totalSpots, 4);
  assert.equal(stats.processedSpots, 2);
  assert.equal(stats.averageOccupancy, 75);
  assert.equal(summarize([[]], now).averageOccupancy, null);
  assert.equal(summarize([[sample(false, 1)]], now).averageOccupancy, 0);
});

test('trend uses elapsed days, handles gaps and does not mutate input', () => {
  const points = [
    { timestamp: new Date(172800000), averageOccupancy: 51 },
    { timestamp: new Date(0), averageOccupancy: 49 },
    { timestamp: new Date(1000), averageOccupancy: null },
  ];
  assert.deepEqual(calculateTrends(points), {
    trend: 'increasing',
    percentagePointsPerDay: 1,
    historicalAverage: 50,
    dataPoints: 2,
  });
  assert.equal(points[0].averageOccupancy, 51);
  assert.equal(calculateTrends([points[0], points[0]]).trend, 'insufficient_data');
});

test('fixture transfers reject overlapping, empty and mismatched paths', () => {
  for (const [src, dest] of [
    ['A', 'A'],
    ['A', 'A/b/c'],
    ['A/b', 'A'],
    ['A/b', 'C'],
    ['A//b', 'C'],
  ]) {
    assert.throws(() => validatePaths(src, dest));
  }
  assert.doesNotThrow(() => validatePaths('A/b', 'A/c'));
});

test('nested snapshots survive serialization', () => {
  const tree = new DataHolder('root');
  tree.addSubDocument(new DataHolder('child', { active: false }));
  const restored = DataHolder.fromObject(JSON.parse(JSON.stringify(tree.toObject())));
  assert.deepEqual(restored.getSummary(), tree.getSummary());
  assert.equal(restored.findSubDocument('child').data.active, false);
  assert.equal(restored.validate(), true);
});
