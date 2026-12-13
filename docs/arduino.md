# Build a stall sensor with Arduino

[Try the sensor lab](https://raedam-front-facing-website.web.app/lab/) · [Board matrix](boards.md) · [ESP32 radio builds](bench.md#build-the-esp32-profiles) · [Packet walkthrough](engineering.md) · [Project overview](../README.md)

The quickest way to check a board is to run **Replay**. Its synthetic echoes exercise the same occupancy filter as the sensor examples. Once the serial output makes sense, change the input to a real sensor.

## Run the first sketch

The repository root is an [Arduino library](https://docs.arduino.cc/arduino-cli/library-specification/). It contains the portable C++11 classifier in [RaedamParking.h](../src/RaedamParking.h) and optional pin and serial helpers in [RaedamArduino.h](../src/RaedamArduino.h). The library has no mandatory third-party dependencies. Only the time-of-flight example imports a separate driver.

**Arduino IDE.** Copy `library.properties`, `src/` and `examples/` into a folder named `RaedamParking` under your sketchbook’s `libraries/` directory. Restart the IDE and open **File → Examples → Raedam Parking → Replay**. Select the connected board and port, upload the sketch and open the serial monitor at 115200 baud.

**Arduino CLI.** From the repository root, compile for an Uno with the commands below. This does not upload anything. To use another board, substitute its core and fully qualified board name from the [matrix](boards.md).

```sh
arduino-cli core update-index
arduino-cli core install arduino:avr@1.8.8
arduino-cli compile --fqbn arduino:avr:uno --library . examples/Replay
```

Replay prints one batch of 13 observations every five seconds. It uses a synthetic clock, so no physical wait is required between observations in a batch.

| Index | Input | Expected state |
| --- | --- | --- |
| 0–2 | Three clear floor echoes | UNKNOWN, UNKNOWN, OPEN |
| 3–5 | Three short echoes | OPEN, OPEN, OCCUPIED |
| 6 | One reading between the two thresholds | OCCUPIED |
| 7–9 | Three missing echoes | OCCUPIED, OCCUPIED, UNKNOWN |
| 10–12 | Three clear echoes | UNKNOWN, UNKNOWN, OPEN |

## Choose an input

| Sketch | Connection | What to check first |
| --- | --- | --- |
| [Replay](../examples/Replay/Replay.ino) | USB serial | Match the table above. |
| [Ultrasonic](../examples/Ultrasonic/Ultrasonic.ino) | Trigger on 4, echo on 5 | Verify the return signal voltage and measure both distances. |
| [CalibrateLight](../examples/CalibrateLight/CalibrateLight.ino) | Photocell voltage divider on A0 | Collect an empty and a covered reference. |
| [LightSensor](../examples/LightSensor/LightSensor.ino) | A0 | Paste the measured references into the sketch. |
| [DigitalPresence](../examples/DigitalPresence/DigitalPresence.ino) | Active-low contact on 2 | Check the output polarity with and without a target. |
| [DualSensor](../examples/DualSensor/DualSensor.ino) | Ultrasonic and photocell together | Confirm that persistent disagreement yields UNKNOWN. |
| [TimeOfFlight](../examples/TimeOfFlight/TimeOfFlight.ino) | VL53L0X breakout on the default I²C bus | Install the optional driver and test a short-range target. |

These are Arduino pin numbers. Check the board’s pinout for its digital labels, ADC range, ground and I²C pins. The examples use one board per serial stream and a sample sensor ID of 260. Give each installation its own ID and map it before using the emulator.

### Ultrasonic

Use a board-compatible sensor with a separate trigger and echo. Connect grounds and use the supply specified for that module. A standard HC-SR04 can return a 5 V echo. For a 3.3 V input, use a suitable logic-level converter or a compatible sensor. Check [Adafruit’s module-specific pinouts](https://learn.adafruit.com/ultrasonic-sonar-distance-sensors/pinouts) before wiring.

1. Measure the sensor-to-floor distance with a clear stall. Then measure the distance to the intended target at several positions.
2. Choose an **enter** threshold above the longest target distance and an **exit** threshold below the shortest clear distance. Keep enter below exit. If those bands overlap, move the sensor or try a different input.
3. Edit `raedam::Range thresholds(100, 110);` in the sketch. The units are centimetres. Readings at 100 cm or closer vote occupied, readings at 110 cm or farther vote open, and the intervening gap holds the last confirmed state.
4. Remove the target, bring it back and interrupt the echo. Check open, occupied and unknown separately. A timeout should never count as an available stall.

The helper generates a 10 µs trigger and calls [pulseIn](https://docs.arduino.cc/language-reference/en/functions/advanced-io/pulseIn/) with a 30,000 µs timeout. The conversion uses a fixed 343 m/s sound speed. Reflections, mounting angle, air temperature and the vehicle’s shape can shift readings. The sketch cannot compensate for these automatically.

### Light or another analog sensor

A light-dependent resistor changes resistance with illumination. Use the photocell and a fixed resistor as a voltage divider, with their junction connected to A0. The divider’s high side must stay within the board’s input range. A 10 kΩ fixed resistor is a common starting point. See [Adafruit’s photocell example](https://learn.adafruit.com/photocells/arduino-code).

1. Run **CalibrateLight** in the expected lighting. With the stall empty, send the lowercase letter `e`.
2. Wait for 32 ADC readings at 100 ms spacing. Cover the sensor as the target would and send `p`.
3. The sketch checks that the means differ by at least 50 counts and that every recorded sample falls on the expected side of the decision bands.
4. Copy the printed declaration into **LightSensor** or **DualSensor** and upload that sketch. The calibration sketch stores its windows in RAM. Copying the result into the sketch keeps it through power cycles.
5. Repeat under bright and dim conditions. A passing calibration only describes the two windows you collected. A cloud, a shadow or a disconnected analog lead can resemble a parked car.

The example sets the ESP32 ADC to 10-bit output. Other examples assume a 0–1023 range. For another resolution, use the same range in calibration and detection, including the `maximum` argument. For a compatible analog distance or reflectance sensor, use its output instead of a photocell and change the serial source to `ANALOG`.

```text
score = clamp((sample − empty) / (parked − empty), 0, 1)
```

For an empty reading of 800 and a parked reading of 300, a reading of 500 gives a score of 0.60 and votes occupied. A reading of 600 gives 0.40 and votes open. Intermediate scores hold. Swapping the endpoints reverses polarity automatically. An invalid calibration or an out-of-range ADC count gives `Evidence::Invalid`.

### Digital or paired inputs

**DigitalPresence** configures `INPUT_PULLUP`. A passive switch to ground or a compatible active-low contact can drive the input. For a powered module, check voltage, common ground and output mode. If its output is active high, use `digital(value, false)` and select the proper input bias for that module.

A single logic line cannot distinguish a broken wire from every legitimate state. A beam sensor also needs to remain interrupted while a vehicle is parked. A momentary crossing pulse cannot establish ongoing occupancy.

**DualSensor** compares the ultrasonic and calibrated light votes before updating the tracker. Matching open, occupied or hold votes pass through. A mismatch or either invalid vote counts as one failure. Three consecutive failures yield unknown. Test changing the light while holding the target still.

### Optical time of flight

Install the optional [Pololu VL53L0X driver](https://github.com/pololu/vl53l0x-arduino) and follow the breakout’s supply and logic requirements. The sketch uses the board’s default `Wire` bus.

```sh
arduino-cli lib install VL53L0X@1.3.1
arduino-cli compile --fqbn arduino:avr:uno --library . examples/TimeOfFlight
```

The short bench profile accepts 3–100 cm. A target at 20 cm lies below the 35 cm enter threshold. A clear path of 70 cm exceeds the 45 cm exit threshold. These are trial positions. The driver’s 50 ms read timeout helps with missing measurements, but it cannot guarantee recovery from a stuck I²C bus. A failed initialization is retried at most once every five seconds.

## Model the trade-offs

The [sensor lab](https://raedam-front-facing-website.web.app/lab/) lets you vary the sample interval, noise and missed readings. Read the [model notes](sensor-model.md) for assumptions and worked examples. The lab uses synthetic conditions. Validate thresholds with your own hardware before trusting the result.

## Use the library in your own sketch

The core accepts a measurement and a 32-bit millisecond timestamp. This example assumes a driver supplies distance in millimetres and a separate validity flag. Keep an independent tracker for each space.

```cpp
#include <RaedamParking.h>

raedam::Range limits(35, 45, 3, 100);
raedam::Tracker parking(3, 3, 5000);

raedam::State observe(uint16_t mm, bool valid, uint32_t now) {
  const auto sample = valid ? limits.distance(mm / 10.0f)
                            : raedam::Evidence::Invalid;
  return parking.update(sample, now);
}
```

| Call | Behaviour |
| --- | --- |
| `Range(enter, exit, low, high).distance(cm)` | Classify an absolute distance. The four defaults are 100, 110, 2 and 400 cm. |
| `Range().echo(microseconds)` | Convert a round trip to distance. Zero means a failed echo. |
| `Analog(empty, parked, maximum, minimumSpan).read(raw)` | Classify ADC counts. Default maximum is 1023 and minimum span is 50. |
| `Reference.add(raw)` and `empty.calibrate(parked, result)` | Accumulate two bounded windows without keeping an array. A failed fit leaves the output unchanged. |
| `digital(level, activeLow)` | Convert a known 0 or 1 to a vote. Pass an invalid value when an external diagnostic reports a fault. |
| `agree(first, second)` | Require matching votes from two sensors. |
| `Sampler(intervalMs).due(now)` | Schedule the first sample immediately and avoid repeated catch-up votes after a late loop. Keep the sampler instance alive. |
| `Tracker(confirmations, failures, staleMs).update(vote, now)` | Return the current state after applying the vote. Defaults are 3, 3 and 5,000 ms. |
| `tracker.tick(now)` | Expire old observations when an asynchronous sensor has no new sample. A call to `update` also checks age first. |
| `tracker.state()`, `pending()`, `failures()`, `reset()` | Read the last state and counters, or clear all history. |

At the default 250 ms cadence, three agreeing samples span 500 ms from the first qualifying reading. Hold and invalid votes break a run of matching votes. A hold counts as fresh evidence but preserves the prior state. Three invalid samples in succession clear that state. A gap of **at least five seconds since the last valid sample** also resets the tracker before it counts the next vote. The elapsed-time arithmetic handles the wrap of a 32-bit millisecond clock.

## Feed the local receiver

Sensor sketches emit one ASCII line per sample at 115200 baud. Replay and calibration produce human-readable diagnostics instead. The server understands the original binary echoes and the newer state lines.

```text
R1,260,LIGHT,UNKNOWN
R1,260,LIGHT,OPEN
R1,260,LIGHT,OCCUPIED
```

Start `npm --prefix Server start` in one terminal. In another, send a short stream from the repository root.

```sh
printf 'R1,260,LIGHT,OPEN\nR1,260,LIGHT,OCCUPIED\n' | node Server/serial.js
```

The listener should receive open, occupied and finally unknown when the pipe closes. To test an attached board, select the correct serial device in a serial reader, configure 115200 baud and pipe its raw output to the same command. Close the IDE serial monitor first.

The [bridge](../Server/serial.js) accepts one sensor and source per process. It forwards state changes immediately to loopback and repeats unchanged observations every 30 seconds. A quiet stream produces an unknown report after five seconds, checked every 250 ms. A sudden host shutdown or lost UDP datagram can still prevent delivery. Consumers must check the timestamp before relying on the last known status.

With the [local Firestore fixture](bench.md#replay-with-firestore), the state is stored in `Occupancy.Occupied` as true, false or null. A portable report has no echo distance, so its `Distance` field is null. The floor calculation skips unknown intervals. None of these examples reads a plate, identifies a driver or verifies payment.
