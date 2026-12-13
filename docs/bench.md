# Sensor bench guide

[Back to the demo](../README.md) · [Arduino sensor examples](arduino.md) · [Packet walkthrough and troubleshooting](engineering.md)

## Start locally

Use the latest Node.js 24 release. The receiver defaults to UDP on `127.0.0.1:15000`. It keeps the latest interval for each of up to 4,096 sensor IDs in memory. Stop it with Ctrl+C.

```sh
npm --prefix Server start
```

For a local hardware test, set `UDP_HOST` to the computer’s address on a private bench network and set `UDP_PORT` if needed. These packets have no authentication. Keep the listener off public networks.

For photocells, digital contacts and other portable sketches, follow the [serial bridge setup](arduino.md#feed-the-local-receiver).

The standalone replay starts its own receiver on an ephemeral loopback port, so it can run alongside the listener. It does not send to the listener above.

## Replay with Firestore

Use Java 25, Node.js 24 and the pinned Firebase CLI below. Everything runs against the disposable project ID `demo-raedam-sensors`. Run from the repository root.

```sh
npm --prefix Server ci --ignore-scripts
npm --prefix Functions/functions ci --ignore-scripts
cd Functions
npx --yes firebase-tools@15.39.0 emulators:exec \
  --only firestore,functions --project demo-raedam-sensors \
  "npm --prefix ../Server run test:integration"
```

This starts a fresh emulator, checks stall mapping, writes and reads intervals, tests restricted client access, and verifies a nested fixture copy. It replays four synthetic UDP packets and changes a simulated battery level from 42% to 18%. The Functions emulator logs a low battery warning. A fourth integration check records a lost light sensor as unknown and then verifies recovery without inventing a distance. The data disappears when the command exits.

To inspect the records, keep the emulators open instead. From `Functions/`, run the following.

```sh
npx --yes firebase-tools@15.39.0 emulators:start \
  --only firestore,functions --project demo-raedam-sensors
```

In a second terminal at the repository root, run the commands below. They operate on the local emulator.

```sh
export FIRESTORE_EMULATOR_HOST=127.0.0.1:18781
node Server/demo.js --emulator
npm --prefix Server run analyze -- Demo North L1
npm --prefix Server run transfer -- Companies/Demo/Data/North/L1 Copies
npm --prefix Server start -- --emulator
```

The demo reserves sensor ID 260 in the fixture. Use a separate ID if testing a board alongside the replay. The report averages each observed stall’s share of occupied intervals for the preceding hour. A fresh replay produces three intervals, one occupied, for 33.33%. This measure does not estimate elapsed parking time. Running the command again computes a fresh report.

The transfer command previews a copy by default. Append `--apply` to copy up to 500 documents into an empty destination in one create-only batch. It checks the resulting tree and leaves the source in place.

### Data layout

| Path | Contents |
| --- | --- |
| `Sensors/260` | Company, location, floor and spot mapping |
| `Companies/Demo/Data/North` | Structure and main-unit battery readings |
| `Companies/Demo/Data/North/L1/260` | Current occupancy, source and latest interval ID |
| `Companies/Demo/Data/North/L1/260/Data/{id}` | Start, end, source, occupancy and latest raw echo distance in inches when available |
| `Companies/Demo/Analytics/North/L1/{timestamp}` | Hourly summary and count of observed stalls |

Repeated reports extend an interval when the state is unchanged and the gap is at most five minutes. Older timestamps are ignored. The receiver timestamps arrivals because neither packet carries a clock.

Only the emulator’s server SDK needs database access. The included Firestore rules deny client operations. Keep these fixtures separate from deployed databases.

## Build the ESP32 profiles

Use Python 3.13 in a virtual environment, a C++17 compiler and PlatformIO Core. Run these commands from the repository root.

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install platformio==6.2.0
c++ -std=c++17 -Wall -Wextra -Werror firmware/test/protocol.cpp -o .venv/protocol
.venv/protocol
pio run
python firmware/test/radios.py
```

The first PlatformIO build downloads the Espressif toolchains. The radio smoke test uses a temporary copy with disposable settings so the optimizer retains the network code. Neither step flashes a device.

| Profile | Purpose | Local settings |
| --- | --- | --- |
| `wifi` | Direct eight-byte UDP datagrams | Network name, passphrase, receiver host and port |
| `mesh` | Text-encoded broadcasts over painlessMesh | Mesh name and passphrase |
| `gateway` | Send its own readings and mesh packets to a BLE peripheral | Matching mesh settings, peer address, service and writable characteristic UUIDs |

A BLE peripheral must supply its own application bridge. The direct Wi-Fi profile is the shortest path to the Node receiver.

For a private bench build, copy [local.example.h](../firmware/src/local.example.h) to `firmware/src/raedam.local.h` and edit the copy. Assign each board a unique sensor ID and select a profile with `pio run -e wifi`, `pio run -e mesh` or `pio run -e gateway`. Keep the local header and compiled binaries private. The serial monitor uses 115200 baud.

The generic `esp32dev` profile inherits GPIO 12 for trigger and GPIO 27 for echo from the prototype. Confirm the board’s pin assignments, voltage compatibility, mounting height and calibration before connecting hardware. The default sampling period is 60 seconds. The local command-line replay sends its four samples in quick succession.

## Packet reference

| Format | Sensor ID | Echo duration in microseconds |
| --- | --- | --- |
| 8-byte ESP32 | Bytes 0–3, unsigned little-endian | Bytes 4–7, unsigned little-endian |
| 3-byte legacy bridge | Byte 0 | Bytes 1–2, unsigned little-endian |

The mesh encodes the eight bytes as 16 lowercase hexadecimal characters to preserve embedded zero bytes. The gateway decodes them before forwarding. The UDP receiver expects binary for these two echo formats. A separate [R1 state format](engineering.md#two-ways-to-report-occupancy) handles text from the serial bridge.

The [C++ encoder test](../firmware/test/protocol.cpp) and [JavaScript decoder test](../Server/test/receiver.test.js) share the vector `04 01 00 00 a0 0f 00 00`. It represents sensor 260 and a 4,000 µs round trip.

```text
distance in cm = echo in µs × 0.0343 ÷ 2
4,000 × 0.0343 ÷ 2 = 68.6 cm
```

The prototype accepts distances from 2 to 400 cm. Distances at or below 100 cm count as occupied. Invalid readings do not clear an occupied stall.
