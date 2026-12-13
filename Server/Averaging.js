import { millis } from './occupancy.js';
import { emulatorDatabase, segment } from './store.js';

const HOUR = 3_600_000;
const round = (value) => Number(value.toFixed(2));

// Average each stall first. A chatty sensor should not outweigh its neighbors.
// This is a share of observed intervals, not a time-weighted utilization rate.
export function summarize(spots, now = new Date()) {
  const end = millis(now);
  const observed = [];
  for (const rows of spots) {
    const recent = rows.filter((record) => {
      const age = end - millis(record.Time?.End);
      return typeof record.Occupied === 'boolean' && age >= 0 && age < HOUR;
    });
    if (recent.length) {
      observed.push(recent.filter((row) => row.Occupied).length / recent.length);
    }
  }
  return {
    timestamp: now,
    totalSpots: spots.length,
    processedSpots: observed.length,
    averageOccupancy: observed.length
      ? round((100 * observed.reduce((a, b) => a + b, 0)) / observed.length)
      : null,
    calculationMethod: 'hourly_interval_share',
  };
}

function floorCollection(db, scope, type) {
  return db
    .collection('Companies')
    .doc(segment(scope.company))
    .collection(type)
    .doc(segment(scope.structure))
    .collection(segment(scope.floor));
}

export async function getAverageFloor(db, scope, now = new Date()) {
  const spots = await floorCollection(db, scope, 'Data').get();
  const history = [];
  for (const spot of spots.docs) {
    const logs = await spot.ref
      .collection('Data')
      .where('Time.End', '>', new Date(millis(now) - HOUR))
      .where('Time.End', '<=', now)
      .get();
    history.push(logs.docs.map((log) => log.data()));
  }
  const stats = summarize(history, now);
  await floorCollection(db, scope, 'Analytics')
    .doc(String(millis(now)))
    .set(stats);
  return stats;
}

export async function getHistoricalData(db, scope, days = 7) {
  const start = new Date(Date.now() - days * 24 * HOUR);
  const records = await floorCollection(db, scope, 'Analytics')
    .where('timestamp', '>=', start)
    .orderBy('timestamp')
    .get();
  return records.docs.map((row) => row.data());
}

export function calculateTrends(history) {
  const values = history.filter(
    (row) => Number.isFinite(millis(row.timestamp)) && Number.isFinite(row.averageOccupancy),
  );
  const n = values.length;
  if (n < 2) return { trend: 'insufficient_data' };
  const xCenter = values.reduce((sum, row) => sum + millis(row.timestamp), 0) / n;
  const yCenter = values.reduce((sum, row) => sum + row.averageOccupancy, 0) / n;
  let covariance = 0;
  let variance = 0;
  for (const row of values) {
    const days = (millis(row.timestamp) - xCenter) / (24 * HOUR);
    covariance += days * (row.averageOccupancy - yCenter);
    variance += days ** 2;
  }
  if (!variance) return { trend: 'insufficient_data' };
  const slope = covariance / variance;
  return {
    trend: Math.abs(slope) < 1 ? 'stable' : slope > 0 ? 'increasing' : 'decreasing',
    percentagePointsPerDay: round(slope),
    historicalAverage: round(yCenter),
    dataPoints: n,
  };
}

if (import.meta.main) {
  const [company, structure, floor] = process.argv.slice(2);
  if (!company || !structure || !floor) {
    console.error('Usage: npm run analyze -- <company> <structure> <floor>');
    process.exitCode = 1;
  } else {
    const db = await emulatorDatabase();
    const scope = { company, structure, floor };
    try {
      console.log(await getAverageFloor(db, scope));
      console.log(calculateTrends(await getHistoricalData(db, scope)));
    } finally {
      await db.terminate();
    }
  }
}
