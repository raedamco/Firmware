import { isIPv4 } from 'node:net';

export const OCCUPIED_CM = 100;
export const WINDOW_MS = 5 * 60_000;
export const DEMO_PROJECT = 'demo-raedam-sensors';

// The original bridge accepts 3-byte packets. The ESP32 sketches write two
// little-endian uint32s. Reading bytes 1 and 2 in an 8-byte packet loses the echo.
export function decodePacket(message) {
  if (!Buffer.isBuffer(message) || ![3, 8].includes(message.length)) {
    throw new RangeError('Expected a 3-byte or 8-byte datagram');
  }
  const wide = message.length === 8;
  const sensorId = wide ? message.readUInt32LE(0) : message[0];
  const echoUs = wide ? message.readUInt32LE(4) : message.readUInt16LE(1);
  const cm = (echoUs * 0.0343) / 2;
  if (cm < 2 || cm > 400) throw new RangeError('No reliable echo');
  return {
    sensorId,
    echoUs,
    distanceCm: Number(cm.toFixed(3)),
    occupied: cm <= OCCUPIED_CM,
  };
}

export function millis(timestamp) {
  if (timestamp instanceof Date) return timestamp.getTime();
  return timestamp?.toMillis?.() ?? NaN;
}

// Only merge contiguous readings for the same stall and state.
// A timeout or an out-of-order packet must never imply that a stall is open.
export function nextInterval(previous, reading, now) {
  const current = millis(now);
  if (!Number.isFinite(current)) throw new TypeError('Invalid sample time');
  const elapsed = current - millis(previous?.Time?.End);
  if (elapsed < 0) return null;
  const extend = elapsed <= WINDOW_MS && previous.Occupied === reading.occupied;
  return {
    extend,
    data: {
      Occupied: reading.occupied,
      Distance: Number((reading.distanceCm / 2.54).toFixed(3)), // historical inches
      Time: { Start: extend ? previous.Time.Start : now, End: now },
    },
  };
}

export function memorySink() {
  const latest = new Map();
  return async (reading, now) => {
    const interval = nextInterval(latest.get(reading.sensorId), reading, now);
    if (!interval) return 'stale';
    latest.set(reading.sensorId, interval.data);
    return interval.extend ? 'extended' : 'started';
  };
}

export function parsePort(input) {
  if (!/^\d+$/.test(String(input)) || Number(input) < 1 || Number(input) > 65535) {
    throw new TypeError('Expected a port between 1 and 65535');
  }
  return Number(input);
}

export function receiverConfig(env) {
  const host = env.UDP_HOST || '127.0.0.1';
  if (!isIPv4(host)) throw new TypeError('UDP_HOST must be a local IPv4 address');
  return { host, port: parsePort(env.UDP_PORT ?? 15000) };
}

export function emulatorHost(env) {
  const address = env.FIRESTORE_EMULATOR_HOST || '';
  const match = /^127\.0\.0\.1:(\d+)$/.exec(address);
  if (!match) throw new Error('Set FIRESTORE_EMULATOR_HOST to 127.0.0.1:<port>');
  return '127.0.0.1:' + parsePort(match[1]);
}
