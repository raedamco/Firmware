# How stall 260 changes state

[Watch the demo](https://raedam-front-facing-website.web.app/#sensor) · [Bench guide](bench.md) · [Portable sensors](arduino.md) · [Repository overview](../README.md)

Four synthetic readings in the [local replay](../Server/demo.js) produce three interval records in the emulator. The third echo changes slightly. The same car is still parked, so the receiver extends the interval.

## From echo to packet

An [ultrasonic measurement](../firmware/src/ultrasonic.cpp) times the round trip of a sound pulse. The board skips a reading if it times out or falls outside the 2–400 cm range. A valid measurement follows one of two paths.

```text
ESP32 ── Wi-Fi ──► UDP receiver ──► memory or local Firestore
  │
  └───── mesh ───► gateway ───────► configured BLE peripheral
```

A separate peripheral would need to bridge the Bluetooth path into an application. The replay exercises the UDP path on loopback, with an eight-byte buffer taking the place of a board.

The [encoder](../firmware/src/protocol.h) writes two unsigned 32-bit integers in little-endian order. The second reading looks like this.

```text
04 01 00 00    a0 0f 00 00
└─────────┘    └─────────┘
   ID 260        4,000 µs
```

The [decoder](../Server/occupancy.js) converts the round-trip time into a one-way distance using the prototype’s assumed speed of sound. Try this from the repository root.

```sh
node --input-type=module <<'JS'
import { decodePacket } from './Server/occupancy.js'
const bytes = Buffer.from('04010000a00f0000', 'hex')
console.log(decodePacket(bytes))
JS
```

```text
{ sensorId: 260, echoUs: 4000, distanceCm: 68.6, occupied: true }
```

At 0.0343 cm per microsecond, the pulse travels 137.2 cm in 4,000 µs. Half that distance is 68.6 cm. The original ESP32 packet path and the receiver compare the unrounded distance with the same 100 cm threshold. The [portable Arduino sketches](arduino.md) apply confirmation and hysteresis on the board before reporting a state.

The earlier three-byte bridge used one byte for the ID and two for the echo. Applying that layout to the frame above would read the ID as 4 and the echo as 1 µs. The receiver now chooses the layout by length. The C++ and JavaScript tests share the same eight-byte example to catch regressions.

## Two ways to report occupancy

| Input | Where the decision happens | Failure behaviour |
| --- | --- | --- |
| Raw 3-byte or 8-byte echo | The receiver compares each valid distance with 100 cm. The command-line replay follows this path. | Invalid frames are dropped. The last observation remains timestamped and may become stale. |
| Portable R1 line | The sketch confirms transitions before reporting the state. The [serial bridge](../Server/serial.js) validates each line and forwards it over loopback. | A sustained sensor error produces UNKNOWN. The bridge also issues UNKNOWN after five seconds of silence or on normal disconnect. |

The text protocol is `R1,<id>,<source>,<state>`. Sensor IDs are unsigned decimal integers from 0 through 4,294,967,295. Sources are `ECHO`, `LIGHT`, `ANALOG`, `DIGITAL`, `DUAL` and `TOF`. States are `OPEN`, `OCCUPIED` and `UNKNOWN`. Serial lines end in LF or CRLF. Each forwarded datagram contains exactly one line without the terminator.

The bridge suppresses duplicate reports between 30-second heartbeats. It accepts one sensor ID and source per input stream. The UDP receiver can accept several streams, and its memory-only mode keeps up to 4,096 recently updated sensor IDs. Both transports are for a local bench network. Neither authenticates the sender.

## What gets written

The [receiver](../Server/UDP_Server.js) timestamps datagrams on arrival and queues writes separately for each sensor. Neither packet format contains a timestamp or sequence number. Serialization preserves arrival order, but the receiver cannot reconstruct the original send order if a network delivers packets late.

In emulator mode, [the adapter](../Server/store.js) looks up the sensor and stall first. A Firestore transaction reads the latest interval, decides whether to extend it and updates the stall. Storing the last interval ID resolves cases where two writes share the same millisecond.

| Reading | Distance | State | Database action |
| --- | ---: | --- | --- |
| 1 | 205.8 cm | Open | Create interval A |
| 2 | 68.6 cm | Occupied | Create interval B |
| 3 | 70.315 cm | Occupied | Keep B’s start time and update its end time and distance |
| 4 | 205.8 cm | Open | Create interval C |

The terminal rounds distances to one decimal place. The historical Firestore `Distance` field stores inches for compatibility. The [fixture layout](bench.md#data-layout) lists the fields and paths.

A change of sensor source also starts a separate interval. Unknown intervals have a null `Occupied` value and trigger a warning. The current stall is marked unknown. These observations cannot establish that a space is empty. All portable state reports leave `Distance` null because their source can be a contact or a light sensor.

The [hourly report](../Server/Averaging.js) considers intervals whose last observation falls within the past hour. For each stall it divides occupied intervals by all observed intervals, then averages those shares across reporting stalls. A stall without data is excluded. With only this replay in the database the answer is **one out of three, or 33.33%**. To measure time parked, a report would need durations and a policy for observation gaps.

Battery levels take a different path. A change to a structure’s `Main Units` map triggers [batteryLevelNotify](../Functions/functions/index.js). The emulator demo writes 42% and then 18%. The UDP frame contains no battery data.

## Firmware builds

For portable Arduino targets and simulated Uno tests, see [the board matrix](boards.md). The sizes below refer to the three original ESP32 radio profiles.

[PlatformIO](../platformio.ini) targets the generic `esp32dev` board with Espressif32 9.0.0 and Arduino 4.0.0. These are local release-build sizes in bytes. The application partition holds 3,145,728 bytes, and PlatformIO reports a RAM budget of 327,680 bytes.

| Profile | Serial-only flash | Serial-only RAM | Radio build flash | Radio build RAM |
| --- | ---: | ---: | ---: | ---: |
| Wi-Fi UDP | 374,637 | 27,592 | 951,477 | 50,328 |
| Mesh | 352,145 | 25,648 | 1,002,776 | 50,948 |
| Mesh to BLE | 942,773 | 38,556 | 1,743,708 | 66,316 |

Blank settings can let the compiler discard unused radio code. The [second build](../firmware/test/radios.py) compiles a temporary copy with disposable settings to check that the network paths link. The sizes describe linked binaries. Runtime memory use and power consumption have not been measured.

## Verification

From a clean checkout with Node.js 24.2 or later, run the following commands.

```sh
npm --prefix Server test
npm --prefix Functions/functions ci --ignore-scripts
npm --prefix Functions/functions test
node Server/demo.js --json
```

The [portable verification guide](boards.md#repeat-the-checks) covers the Arduino CLI build matrix, the AVR simulator and the desktop classifier tests. The [bench guide](bench.md) includes the [end-to-end tests](bench.md#replay-with-firestore) and the [C++ and board builds](bench.md#build-the-esp32-profiles). The [GitHub Actions workflow](../.github/workflows/verify.yml) runs these checks on pushes and pull requests. It does not flash hardware or deploy any Firebase services.

## Troubleshooting

| Observation | What to check |
| --- | --- |
| Serial output says `local only` | Blank settings disable networking. Check the selected profile and the private header. Wi-Fi needs a receiver host and a network passphrase of at least eight characters. |
| The listener stays quiet when the demo runs | The replay opens its own temporary UDP port. To test the regular listener separately, send the example packet below. |
| The board skips a reading | The echo timed out or measured outside the accepted range. An invalid sample leaves the last known state unchanged. |
| The receiver reports `unknown sensor` | The emulator fixture maps ID 260. The default board header uses ID 8. Set the private header to the mapped ID or add a separate mapping. |
| The receiver reports `unknown stall` | The sensor mapping exists but its target stall document is missing. Check the company, structure, floor and spot ID. |
| The receiver drops a sample | The pending write count reached 256. Check the emulator and reduce the sample rate. UDP has no acknowledgement or replay mechanism here. |

To check the default listener, start `npm --prefix Server start` in one terminal. Run this in a second terminal and look for `sensorId: 260` and `occupied: true` in the first.

```sh
node --input-type=module <<'JS'
import { createSocket } from 'node:dgram'
const socket = createSocket('udp4')
const packet = Buffer.from('04010000a00f0000', 'hex')
socket.send(packet, 15000, '127.0.0.1', () => socket.close())
JS
```
