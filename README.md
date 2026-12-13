# Raedam · Parking sensors

**How long does it take to tell that a car has parked?** An echo from a floor 205.8 cm away takes 12 milliseconds. A roof 68.6 cm away returns it in four. The harder question is how many readings to trust before telling a driver the space is taken.

[![Sensor checks](https://github.com/raedamco/Firmware/actions/workflows/verify.yml/badge.svg)](https://github.com/raedamco/Firmware/actions/workflows/verify.yml)

[**Experiment in the sensor lab**](https://raedam-front-facing-website.web.app/lab/) · [Build with Arduino](docs/arduino.md) · [View the board matrix](docs/boards.md) · [Read the math](docs/sensor-model.md)

[![A 10-minute stop goes from missed to detected as scan intervals shorten. The lab then compares ultrasonic sensing with a paired light sensor.](docs/sensor.gif)](https://raedam-front-facing-website.web.app/media/sensor.mp4)

**[Watch the 33-second walkthrough](docs/sensor.mp4)** · [Parking conditions](docs/lab.png) · [Paired readings](docs/sensor.png)

This silent recording shows two experiments in the [running lab](https://raedam-front-facing-website.web.app/lab/). Both require three matching scans.

- **0–19 seconds · How much of a visit goes unseen?** Switch from a 45-minute stay to a 10-minute stop. With perfect readings and random arrival times, the chance of missing the entire stop falls from 100% at five-minute intervals to 50% at four minutes and 0% at one minute. The dollar estimates assume 100 visits a day at $2 per hour and 20% of unseen time unpaid.
- **19–33 seconds · How quickly can a sensor respond?** Compare ultrasound alone with ultrasound and light together. Then change the ultrasonic scan interval from 250 to 500 and 750 ms. At 750 ms, the gap between the first and third scans alone takes the entire 1.5-second deadline.

The slow polling examples explore a hypothetical design. The portable firmware marks readings stale after five seconds. The [model notes](docs/sensor-model.md#parking-economics) explain the timing and revenue estimates.

## Build a sensor

[Seven sketches](examples) share a portable, allocation-free [C++ classifier](src/RaedamParking.h). Start with [Replay](examples/Replay/Replay.ino) to check serial output. Then choose an input and calibrate it against a clear space and a target.

| Input | Start here | Decision |
| --- | --- | --- |
| Ultrasonic | [Trigger and echo](examples/Ultrasonic/Ultrasonic.ino) | At or below 100 cm votes occupied. At or above 110 cm votes open. The gap prevents chatter. |
| Light | [Calibrate](examples/CalibrateLight/CalibrateLight.ino) → [Photoresistor](examples/LightSensor/LightSensor.ino) | Compare the ADC reading to two measured references. Either polarity works. |
| Digital | [Presence switch](examples/DigitalPresence/DigitalPresence.ino) | Configure the active level for a compatible binary presence output. |
| Paired | [Ultrasound and light](examples/DualSensor/DualSensor.ino) | Accept agreement. Conflicts count as invalid observations. |
| Optical time of flight | [VL53L0X](examples/TimeOfFlight/TimeOfFlight.ino) | Short-range bench profile with a separate I²C driver and its own limits. |

The portable sketches sample every 250 ms and require three consecutive matching votes. Three invalid readings or a stale stream produce **UNKNOWN**. The [serial bridge](Server/serial.js) forwards changes to the local UDP receiver. The [installation guide](docs/arduino.md) covers pins, signal voltages, calibration and adapting another sensor.

## Tolerance and timing

For a scan interval Δ and **k** matching votes, an ideal sensor confirms between **(k − 1)Δ** and **kΔ** after arrival. The spread comes from where the arrival falls between scans. Three votes at 250 ms give a 500–750 ms window. At 750 ms the third sample almost always arrives too late for a 1.5-second stop.

| Scan interval | Ideal delay | Miss by 1.5 s | At least one false occupied signal in an empty hour |
| ---: | ---: | ---: | ---: |
| 100 ms | 200–300 ms | 0.00000170% | 65.16% |
| 250 ms | 500–750 ms | 0.0144% | 1.345% |
| 500 ms | 1,000–1,500 ms | 0.7469% | 0.00211% |
| 750 ms | 1,500–2,250 ms | 100% | 0.0000815% |

These are **modeled ultrasonic estimates**. The default assumptions include 6 cm distance noise and 80 ms interference persistence. One obstruction can affect several successive scans. The hourly column counts even one false confirmation during an hour, regardless of its duration. [Change the assumptions](https://raedam-front-facing-website.web.app/lab/) or [derive each rate, including the bias and rounding margins](docs/sensor-model.md).

[![Risk of missing an arrival and reporting a false occupancy for paired ultrasonic and light readings](docs/sensor.png)](https://raedam-front-facing-website.web.app/lab/#technical)

## The original ESP32 path

- **Measures one space at a time.** The [ESP32](firmware/src/main.cpp) times each return pulse. The receiver marks a space occupied when a valid echo places a surface within 100 cm. A missing echo leaves the previous state alone.
- **Sends a reading in eight bytes.** The sensor ID and echo duration travel directly over Wi-Fi or through a mesh to a Bluetooth relay. The [decoder](Server/occupancy.js) also understands the original three-byte bridge format.
- **Keeps one record per continuous observation.** Repeated readings extend the same interval. A different state or a gap over five minutes starts a new one. The [Firestore adapter](Server/store.js) writes the interval and current stall state together.
- **Flags equipment that needs attention.** The [event handlers](Functions/functions/index.js) log changes in battery readings and warn below 20%. The [floor report](Server/Averaging.js) counts how many stalls actually reported during the hour.

## Try it without hardware

Use an up-to-date Node.js 24 installation. This separate single-echo replay uses the original ESP32 packet format. It runs entirely on your computer, with no package installation or Firebase account.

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
| [Receiver and reporting](Server/test) | 16 tests passed, including real loopback packets, malformed echoes, ordering and reporting gaps. |
| [Firebase events](Functions/functions/test) | 5 tests passed for battery changes, occupancy status and the two trigger handlers. |
| [End-to-end replay](Server/integration/store.test.js) | 4 tests passed against local emulators. Four readings produced three intervals, and the simulated battery drop triggered a warning. |
| [Portable Arduino](docs/boards.md) | All 140 combinations compiled across 20 targets and eight core packages. The Uno simulator reproduced 50 expected serial observations across five binary sketches. |
| [C++ classification](firmware/test/portable.cpp) | Six suites covered all 65,536 two-byte echo durations, light calibration, digital inputs, paired readings, timeouts and timer rollover. |
| [ESP32 firmware](docs/engineering.md#firmware-builds) | The C++ packet test passed. All three profiles compiled with blank settings and again with their radio code linked. |

**Still to verify on a physical board.** The sensor’s mounting height, reflections from different vehicles, wireless range and delivery through a BLE peripheral need bench and garage testing. The 100 cm cutoff is a prototype setting. Occupancy alone cannot establish who parked or whether they paid.

## Engineering guide

| Start here | What you’ll find |
| --- | --- |
| [Follow one packet](docs/engineering.md) | Decode the bytes from the local replay, follow a state change and interpret the resulting report. |
| [Build a sensor](docs/bench.md#build-the-esp32-profiles) | Board profiles, pin assignments, sampling interval and private bench settings. |
| [Run the emulators](docs/bench.md#replay-with-firestore) | Create the sample garage, inspect the data, calculate a report and preview a copy. |
| [Troubleshoot a reading](docs/engineering.md#troubleshooting) | Distinguish missing echoes, unmapped sensors and dropped samples. |
| [Repeat the checks](docs/engineering.md#verification) | Local tests, build sizes and [CI configuration](.github/workflows/verify.yml). |

## The rest of Raedam

The [driver app](https://github.com/raedamco/Apps) follows a parking visit. The [enforcement console](https://theory-parking.web.app/) pairs occupancy with parking sessions, and [facility operations](https://raedam-internal.web.app/) shows the garage as a whole. Both web demos use separate sample data.

[Explore the project](https://raedam-front-facing-website.web.app/) · [Browse the repositories](https://github.com/raedamco)
