# Raedam · Parking sensors

[Watch the 14-second demo](docs/sensor.mp4) · [Explore Raedam](https://raedam-front-facing-website.web.app/) · [Open the enforcement console](https://theory-parking.web.app/) · [View facility operations](https://raedam-internal.web.app/)

An ultrasonic sensor above a parking space measures how long it takes sound to bounce back. When a car parks, its roof is closer than the floor. Raedam used that shorter echo to tell a parking operator that the space was occupied.

[![A car parks in stall 260. Its roof is 68.6 cm from the overhead sensor, inside the 100 cm occupancy threshold.](docs/sensor.png)](docs/sensor.mp4)

The animation follows four simulated readings processed by the receiver in this repository. The online consoles use separate sample data. A sensor reading alone cannot identify a driver or establish whether a permit is valid.

## Replay the visit

With Node.js 24.2 or later, run this from the repository root. The replay sends real UDP packets over loopback and exits. It needs no board, package installation, account or credentials.

```sh
node Server/demo.js
```

| Stall 260 | Echo time | Distance | Receiver action |
| --- | ---: | ---: | --- |
| Empty | 12,000 µs | 205.8 cm | Start an open interval |
| Car arrives | 4,000 µs | 68.6 cm | Start an occupied interval |
| Car stays | 4,100 µs | 70.3 cm | Extend the occupied interval |
| Car leaves | 12,000 µs | 205.8 cm | Start a new open interval |

Use `node Server/demo.js --json` for newline-delimited observations.

## Follow a reading

1. **Measure.** The [ESP32 firmware](firmware/src/main.cpp) takes a fresh sample and skips timeouts. Three build profiles support direct UDP, a mesh node and a Bluetooth relay.
2. **Decode.** The [receiver](Server/occupancy.js) accepts both historical packet formats. It calculates distance, validates the measurement and applies a 100 cm threshold.
3. **Record.** The [Firestore adapter](Server/store.js) maps sensors to stalls. A transaction updates the current state and the matching interval together.
4. **Review.** The [event handlers](Functions/functions/index.js) log new observations and battery changes. [Floor reports](Server/Averaging.js) separate unobserved stalls from empty ones.

## Build and verify

| Check | Command from the repository root |
| --- | --- |
| Receiver and UDP tests | `npm --prefix Server test` |
| Firebase handlers | `npm --prefix Functions/functions ci && npm --prefix Functions/functions test` |
| ESP32 builds | `pio run` with PlatformIO Core 6.2.0 |
| Full local replay | [Firestore and Functions emulator guide](docs/bench.md#replay-with-firestore) |

[Bench setup and packet reference](docs/bench.md) · [Continuous integration](.github/workflows/verify.yml) · [Driver app](https://github.com/raedamco/Apps)

This is a working reconstruction of Raedam’s parking prototype. The default firmware runs in serial-only mode, and the receiver uses memory. The radio profiles need a physical bench test before field use.
