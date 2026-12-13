# Board matrix and test results

[Arduino guide](arduino.md) · [ESP32 build sizes](engineering.md#firmware-builds) · [Bench tests](bench.md) · [Sources](../src)

**Seven sketches compiled for 20 board targets.** The local build used Arduino CLI 1.6.0, eight official board packages and the optional Pololu VL53L0X 1.3.1 library. The firmware also ran in an ATmega328P simulator. No physical board was attached during these checks.

## Build results

Each row covers [Replay, CalibrateLight, DigitalPresence, DualSensor, LightSensor, TimeOfFlight and Ultrasonic](../examples). The two size columns show the **Ultrasonic** sketch’s program bytes and static RAM bytes as reported by the compiler with default board options. The Due toolchain reported program size only. Linked sizes can change with the toolchain. They exclude the runtime stack and do not establish battery life or sampling accuracy.

| Board | Arduino CLI target | Core version | Compiled | Program | RAM |
| --- | --- | --- | ---: | ---: | ---: |
| Uno | `arduino:avr:uno` | 1.8.8 | 7/7 | 3,700 | 260 |
| Nano | `arduino:avr:nano` | 1.8.8 | 7/7 | 3,700 | 260 |
| Mega 2560 | `arduino:avr:mega` | 1.8.8 | 7/7 | 4,434 | 260 |
| Leonardo | `arduino:avr:leonardo` | 1.8.8 | 7/7 | 5,850 | 225 |
| Micro | `arduino:avr:micro` | 1.8.8 | 7/7 | 5,852 | 225 |
| Pro / Pro Mini | `arduino:avr:pro` | 1.8.8 | 7/7 | 3,700 | 260 |
| Nano Every | `arduino:megaavr:nona4809` | 1.8.8 | 7/7 | 4,686 | 219 |
| Uno WiFi Rev2 | `arduino:megaavr:uno2018` | 1.8.8 | 7/7 | 4,836 | 219 |
| Due, native USB | `arduino:sam:arduino_due_x` | 1.6.12 | 7/7 | 13,144 | — |
| Nano 33 IoT | `arduino:samd:nano_33_iot` | 1.8.14 | 7/7 | 13,840 | 3,616 |
| MKR WiFi 1010 | `arduino:samd:mkrwifi1010` | 1.8.14 | 7/7 | 14,684 | 3,056 |
| MKR Zero | `arduino:samd:mkrzero` | 1.8.14 | 7/7 | 13,600 | 2,460 |
| Zero, native USB | `arduino:samd:arduino_zero_native` | 1.8.14 | 7/7 | 14,048 | 3,040 |
| Uno R4 Minima | `arduino:renesas_uno:minima` | 1.6.0 | 7/7 | 39,808 | 3,996 |
| Uno R4 WiFi | `arduino:renesas_uno:unor4wifi` | 1.6.0 | 7/7 | 52,732 | 6,796 |
| Nano R4 | `arduino:renesas_uno:nanor4` | 1.6.0 | 7/7 | 39,848 | 3,996 |
| Nano 33 BLE | `arduino:mbed_nano:nano33ble` | 4.6.0 | 7/7 | 87,456 | 44,608 |
| Nano RP2040 Connect | `arduino:mbed_nano:nanorp2040connect` | 4.6.0 | 7/7 | 92,837 | 43,540 |
| Raspberry Pi Pico | `arduino:mbed_rp2040:pico` | 4.6.0 | 7/7 | 92,608 | 42,880 |
| Nano ESP32 | `arduino:esp32:nano_nora` | 2.0.18-arduino.5 | 7/7 | 287,277 | 30,608 |

The portable sketches use USB serial or the board’s serial pins. Selecting an Arduino Nano ESP32 in this table builds the portable library. For the original Wi-Fi, mesh and Bluetooth relay, use the separate [PlatformIO profiles](bench.md#build-the-esp32-profiles).

## What ran

| Test | Observation |
| --- | --- |
| [Desktop classifier](../firmware/test/portable.cpp) | Six suites checked all 65,536 two-byte echo durations, all 1,024 10-bit ADC readings in both directions, reference windows, digital polarity, paired votes, failures and timer rollover. |
| [Binary encoder](../firmware/test/protocol.cpp) | The eight-byte packet and mesh text representation matched the receiver’s test vector. |
| [Arduino Uno simulation](../firmware/test/simulator/replay.js) | Five compiled sketches produced 50 expected UART lines. The simulator executed the actual AVR instruction stream. |
| [Receiver](../Server/test) | 16 tests exercised UDP, both binary layouts, serial input, observation expiry, reporting and fixture paths. |
| [Event handlers](../Functions/functions/test) | Five tests checked battery changes, occupancy transitions and the distinction between an unknown stall and an open one. |
| [Local emulators](../Server/integration/store.test.js) | Four tests verified stall mapping, updates, interval persistence, client restrictions, copying, battery changes and a lost sensor’s recovery. |

The [AVR simulator](https://github.com/wokwi/avr8js) loads the Uno HEX file and supplies virtual timer, serial, ADC and GPIO peripherals. Replay prints 13 states and a completion line. LightSensor and DigitalPresence each see three open, three occupied and three open samples. Ultrasonic and DualSensor see three long echoes, three short echoes and three timeouts. The tests read the serial output after every sample, including the initial unknown state.

The simulator does not exercise a real photocell, optical module, ultrasonic transducer, cable or radio. Calibration and the VL53L0X sketch were compile-checked across the matrix. Actual mounting geometry, ambient light, sensor drift, noisy power and vehicle shape still need physical evaluation.

## Repeat the checks

Use Python 3 and Arduino CLI 1.6.0 from the repository root. The [build script](../firmware/test/build_examples.py) installs dependencies only when given `--install`. It never uploads firmware.

```sh
# One family, including Uno, Nano, Mega, Leonardo, Micro and Pro Mini
python3 firmware/test/build_examples.py --family avr --install

# All 140 combinations, including first-time board downloads
python3 firmware/test/build_examples.py --install
```

The full matrix downloads several gigabytes of toolchains. For a single sketch use the [individual commands](arduino.md#run-the-first-sketch). The [CI workflow](../.github/workflows/verify.yml) runs one job per family.

For the AVR simulation, install `arduino:avr@1.8.8` as above and use Node.js 24. The runner builds its own Uno images under the OS temporary directory.

```sh
npm --prefix firmware/test/simulator ci --ignore-scripts
npm --prefix firmware/test/simulator test
```

For native tests, use a desktop C++ compiler. These do not need Arduino headers.

```sh
c++ -std=c++11 -Wall -Wextra -Werror -pedantic firmware/test/portable.cpp -o /tmp/raedam-portable
/tmp/raedam-portable
c++ -std=c++17 -Wall -Wextra -Werror firmware/test/protocol.cpp -o /tmp/raedam-protocol
/tmp/raedam-protocol
```

For the JavaScript checks see the [receiver and event handler commands](engineering.md#verification) and [emulator walkthrough](bench.md#replay-with-firestore).
