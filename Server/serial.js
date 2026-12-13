// Pipe one sensor's newline-delimited output into the local UDP receiver.
// No device is opened automatically. The bridge never sends to a remote host.
import { createInterface } from 'node:readline';
import { createSocket } from 'node:dgram';
import { decodeLine, parsePort } from './occupancy.js';

export function streamMonitor(send, now = Date.now) {
  let last, receivedAt, sentAt;
  function sendUnknown() {
    if (!last || last.occupied === null) return;
    last = { ...last, occupied: null };
    sentAt = now();
    send(['R1', last.sensorId, last.source, 'UNKNOWN'].join(','));
  }
  function check() {
    if (last && now() - receivedAt >= 5000) sendUnknown();
  }
  function receive(line) {
    const row = decodeLine(line);
    check();
    if (last && (last.sensorId !== row.sensorId || last.source !== row.source)) {
      throw new Error('Use one sensor and source per serial stream');
    }
    receivedAt = now();
    if (!last || last.occupied !== row.occupied || receivedAt - sentAt >= 30000) {
      sentAt = receivedAt;
      send(line);
    }
    last = row;
  }
  return { receive, check, disconnect: sendUnknown };
}

export async function bridge(input, port) {
  const socket = createSocket('udp4');
  // Wait for the final state to leave the socket before closing a short
  // replay. dgram.send() is asynchronous even on loopback.
  let draining = Promise.resolve();
  const monitor = streamMonitor(
    (line) => {
      draining = draining.then(
        () =>
          new Promise((resolve) => {
            socket.send(line, port, '127.0.0.1', (error) => {
              if (error) {
                console.error(error.message);
                process.exitCode = 1;
              }
              resolve();
            });
          }),
      );
    },
    () => performance.now(),
  );
  const lines = createInterface({ input, crlfDelay: Infinity });
  const timer = setInterval(monitor.check, 250);
  const stop = () => lines.close();
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  try {
    for await (const line of lines) {
      try {
        monitor.receive(line);
      } catch (error) {
        console.warn(error.message);
      }
    }
  } finally {
    clearInterval(timer);
    process.off('SIGINT', stop);
    process.off('SIGTERM', stop);
    monitor.disconnect();
    await draining;
    socket.close();
  }
}

if (import.meta.main) {
  await bridge(process.stdin, parsePort(process.env.UDP_PORT ?? 15000));
}
