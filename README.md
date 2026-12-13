# Raedam · Parking sensors

**When a car pulls into stall 260, the echo comes back eight milliseconds sooner.** An ultrasonic sensor above the space hears the roof instead of the floor. An ESP32 sends the timing to a receiver, which marks the stall occupied and keeps track of the visit until the car leaves.

[![Sensor checks](https://github.com/raedamco/Firmware/actions/workflows/verify.yml/badge.svg)](https://github.com/raedamco/Firmware/actions/workflows/verify.yml)

[![An overhead sensor follows a car into and out of stall 260. The display changes from open to occupied and back to open.](docs/sensor.gif)](docs/sensor.mp4)

**[Watch the 14-second demo](https://raedam-front-facing-website.web.app/#sensor)** · [Download the MP4](docs/sensor.mp4) · [View a still](docs/sensor.png)

The car is animated. The distances and the changes on the right come from [four simulated echoes](Server/demo.js) sent over UDP to the same receiver you can run below. The film compresses the time between readings.

| | | | |
| :-: | :-: | :-: | :-: |
| ![Echo bouncing off the floor](docs/empty.png) | ![Car entering the stall](docs/arrival.png) | ![Echo bouncing off the roof](docs/parked.png) | ![Car pulling away](docs/departure.png) |
| **Empty.** The floor is 205.8 cm away. | **Arrival.** The roof shortens the echo from 12 to 4 ms. | **Parked.** A second reading extends the same visit. | **Departure.** The next floor echo opens the stall again. |

## What it does

- **Measures one space at a time.** The [ESP32](firmware/src/main.cpp) times each return pulse. The receiver marks a space occupied when a valid echo places a surface within 100 cm. A missing echo leaves the previous state alone.
- **Sends a reading in eight bytes.** The sensor ID and echo duration travel directly over Wi-Fi or through a mesh to a Bluetooth relay. The [decoder](Server/occupancy.js) also understands the original three-byte bridge format.
- **Keeps one record per continuous observation.** Repeated readings extend the same interval. A different state or a gap over five minutes starts a new one. The [Firestore adapter](Server/store.js) writes the interval and current stall state together.
- **Flags equipment that needs attention.** The [event handlers](Functions/functions/index.js) log changes in battery readings and warn below 20%. The [floor report](Server/Averaging.js) counts how many stalls actually reported during the hour.

## Try it without hardware

Use an up-to-date Node.js 24 installation. The replay runs entirely on your computer, with no package installation or Firebase account.

```sh
git clone https://github.com/raedamco/Firmware.git
cd Firmware
node Server/demo.js
```

```text
  STALL     ECHO        DISTANCE     STATUS       LOG

  260     12000 μs     205.8 cm     OPEN         interval started
  260      4000 μs      68.6 cm     OCCUPIED     interval started
  260      4100 μs      70.3 cm     OCCUPIED     interval extended
  260     12000 μs     205.8 cm     OPEN         interval started
```

Try changing the third duration in [the replay](Server/demo.js) from `4100` to `6000`. That puts the surface 102.9 cm away. The third reading now opens the space, and the fourth extends that open interval.

## Status

This is a reconstruction of Raedam’s parking prototype. These checks ran locally.

| Verified | Result |
| --- | --- |
| [Receiver and reporting](Server/test) | 11 tests passed, including real loopback packets, malformed echoes, ordering and reporting gaps. |
| [Firebase events](Functions/functions/test) | 4 tests passed for battery changes, occupancy status and the two trigger handlers. |
| [End-to-end replay](Server/integration/store.test.js) | 3 tests passed against local emulators. Four readings produced three intervals, and the simulated battery drop triggered a warning. |
| [ESP32 firmware](docs/engineering.md#firmware-builds) | The C++ packet test passed. All three profiles compiled with blank settings and again with their radio code linked. |

**Still to verify on a physical board.** The sensor’s mounting height, reflections from different vehicles, wireless range and delivery through a BLE peripheral need bench and garage testing. The 100 cm cutoff is a prototype setting. Occupancy alone cannot establish who parked or whether they paid.

## Engineering guide

| Start here | What you’ll find |
| --- | --- |
| [Follow one packet](docs/engineering.md) | Decode the bytes from the film, follow a state change and interpret the resulting report. |
| [Build a sensor](docs/bench.md#build-the-esp32-profiles) | Board profiles, pin assignments, sampling interval and private bench settings. |
| [Run the emulators](docs/bench.md#replay-with-firestore) | Create the sample garage, inspect the data, calculate a report and preview a copy. |
| [Troubleshoot a reading](docs/engineering.md#troubleshooting) | Distinguish missing echoes, unmapped sensors and dropped samples. |
| [Repeat the checks](docs/engineering.md#verification) | Local tests, build sizes and [CI configuration](.github/workflows/verify.yml). |

## The rest of Raedam

The [driver app](https://github.com/raedamco/Apps) follows a parking visit. The [enforcement console](https://theory-parking.web.app/) pairs occupancy with parking sessions, and [facility operations](https://raedam-internal.web.app/) shows the garage as a whole. Both web demos use separate sample data.

[Explore the project](https://raedam-front-facing-website.web.app/) · [Browse the repositories](https://github.com/raedamco)
