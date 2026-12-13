import { createSocket } from 'node:dgram';
import { once } from 'node:events';
import { decodePacket, memorySink, receiverConfig } from './occupancy.js';
import { emulatorDatabase, firestoreSink } from './store.js';

export function createReceiver({
  save = memorySink(),
  report = console.log,
  warn = console.warn,
} = {}) {
  const socket = createSocket('udp4');
  // Serialize writes per sensor so concurrent samples cannot reorder state
  // transitions. Cap pending writes to protect slow local emulators.
  const tails = new Map();
  let pending = 0;

  socket.on('message', (message) => {
    let sample;
    try {
      sample = decodePacket(message);
    } catch (error) {
      warn(error.message);
      return;
    }
    if (pending >= 256) return warn('Receiver busy, dropped sample');
    const now = new Date();
    const id = sample.sensorId;
    ++pending;
    const operation = (tails.get(id) ?? Promise.resolve())
      .then(() => save(sample, now))
      .then((result) => report({ ...sample, time: now.toISOString(), result }))
      .catch((error) => warn('Sample failed: ' + error.message))
      .finally(() => {
        --pending;
        if (tails.get(id) === operation) tails.delete(id);
      });
    tails.set(id, operation);
  });
  return {
    socket,
    async close() {
      await new Promise((resolve) => socket.close(resolve));
      await Promise.all(tails.values());
    },
  };
}

async function main() {
  const { host, port } = receiverConfig(process.env);
  const db = process.argv.includes('--emulator') ? await emulatorDatabase() : null;
  const receiver = createReceiver({ save: db ? firestoreSink(db) : memorySink() });
  receiver.socket.bind(port, host);
  await once(receiver.socket, 'listening');
  console.log('Listening on ' + host + ':' + port + (db ? ' (local Firestore)' : ' (memory only)'));
  let closing = false;
  async function shutdown() {
    if (closing) return;
    closing = true;
    await receiver.close();
    await db?.terminate();
  }
  receiver.socket.on('error', (error) => {
    console.error(error.message);
    process.exitCode = 1;
    void shutdown();
  });
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

if (import.meta.main)
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
