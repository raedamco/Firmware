// A persistent disagreement forces UNKNOWN. Never count a failure as open.
#include <RaedamParking.h>
#include <RaedamArduino.h>

raedam::EchoPins sensor(4, 5);
raedam::Analog light(800, 300, 1023);
raedam::Tracker stall;
raedam::Sampler sampler;

void setup() {
  Serial.begin(115200);
#if defined(ARDUINO_ARCH_ESP32)
  analogReadResolution(10);  // Match the 0–1023 calibration range.
#endif
  sensor.begin();
}

void loop() {
  if (!sampler.due(millis())) return;
  const auto range = raedam::Range().echo(sensor.pulse());
  const auto both = raedam::agree(range, light.read(analogRead(A0)));
  raedam::report(Serial, 260, "DUAL", stall.update(both, millis()));
}
