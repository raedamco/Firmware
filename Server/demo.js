import { createSocket } from 'node:dgram';
import { once } from 'node:events';
import { createReceiver } from './UDP_Server.js';
import { emulatorDatabase, firestoreSink } from './store.js';

const readings = [12000, 4000, 4100, 12000];
const asJson = process.argv.includes('--json');
const db = process.argv.includes('--emulator') ? await emulatorDatabase() : null;
if (db) {
  const garage = db.doc('Companies/Demo/Data/North');
  const batch = db.batch();
  batch.set(db.doc('Sensors/260'), {
    Company: 'Demo',
    Location: 'North',
    Floor: 'L1',
    SpotID: 260,
  });
  batch.set(garage, { 'Main Units': { A: { 'Battery Level': 42 } } });
  batch.set(garage.collection('L1').doc('260'), { Label: '260' }, { merge: true });
  await batch.commit();
  await garage.update({ 'Main Units.A.Battery Level': 18 });
}

const client = createSocket('udp4');
const feedback = new EventTarget();
const receiver = createReceiver({
  save: db ? firestoreSink(db) : undefined,
  report(sample) {
    const state = sample.occupied ? 'OCCUPIED' : 'OPEN';
    if (asJson) console.log(JSON.stringify(sample));
    else
      console.log(
        [
          '  ' + sample.sensorId,
          String(sample.echoUs).padStart(5) + ' μs',
          sample.distanceCm.toFixed(1).padStart(5) + ' cm',
          state.padEnd(8),
          'interval ' + sample.result,
        ].join('     '),
      );
    feedback.dispatchEvent(new Event('sample'));
  },
});
receiver.socket.bind(0, '127.0.0.1');
await once(receiver.socket, 'listening');
if (!asJson) console.log('\n  STALL     ECHO        DISTANCE     STATUS       LOG\n');
try {
  for (const echoUs of readings) {
    const packet = Buffer.alloc(8);
    packet.writeUInt32LE(260, 0);
    packet.writeUInt32LE(echoUs, 4);
    const next = once(feedback, 'sample', { signal: AbortSignal.timeout(5000) });
    client.send(packet, receiver.socket.address().port, '127.0.0.1');
    await next;
  }
} finally {
  client.close();
  await receiver.close();
  await db?.terminate();
}
