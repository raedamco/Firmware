import { DEMO_PROJECT, emulatorHost, nextInterval } from './occupancy.js';

// No credentials or cloud endpoint. Import only for explicit emulator sessions.
export async function emulatorDatabase() {
  const host = emulatorHost(process.env);
  const { Firestore } = await import('@google-cloud/firestore');
  return new Firestore({ projectId: DEMO_PROJECT, host, ssl: false });
}

export function segment(id) {
  if (typeof id === 'number' && Number.isSafeInteger(id)) return String(id);
  if (typeof id !== 'string' || !id.trim() || id.includes('/') || /^\.{1,2}$/.test(id)) {
    throw new TypeError('Invalid Firestore path segment');
  }
  return id;
}

export function firestoreSink(db) {
  return (reading, now) =>
    db.runTransaction(async (tx) => {
      const sensor = await tx.get(db.collection('Sensors').doc(String(reading.sensorId)));
      if (!sensor.exists) return 'unknown sensor';
      const { Company, Location, Floor, SpotID } = sensor.data();
      const spot = db
        .collection('Companies')
        .doc(segment(Company))
        .collection('Data')
        .doc(segment(Location))
        .collection(segment(Floor))
        .doc(segment(SpotID));
      const snapshot = await tx.get(spot);
      if (!snapshot.exists) return 'unknown stall';
      const logs = spot.collection('Data');
      // Two messages can arrive within one millisecond. Remember the exact
      // previous interval instead of breaking timestamp ties by random ID.
      const priorId = snapshot.get('Occupancy.LastInterval');
      const last = priorId
        ? await tx.get(logs.doc(segment(priorId)))
        : (await tx.get(logs.orderBy('Time.End', 'desc').limit(1))).docs[0];
      const next = nextInterval(last?.data(), reading, now);
      if (!next) return 'stale';

      const target = next.extend ? last.ref : logs.doc();
      if (next.extend) {
        tx.update(target, { 'Time.End': now, Distance: next.data.Distance });
      } else {
        tx.create(target, next.data);
      }
      // Preserve unrelated fields, including any permit information.
      tx.update(spot, {
        'Occupancy.Occupied': reading.occupied,
        'Occupancy.Source': next.data.Source,
        'Occupancy.UpdatedAt': now,
        'Occupancy.LastInterval': target.id,
      });
      return next.extend ? 'extended' : 'started';
    });
}
