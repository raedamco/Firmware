// Run CalibrateLight first. Replace the two endpoints with your ADC counts.
#include <RaedamParking.h>
#include <RaedamArduino.h>

raedam::Analog light(800, 300, 1023);
raedam::Tracker stall;
raedam::Sampler sampler;

void setup() {
  Serial.begin(115200);
#if defined(ARDUINO_ARCH_ESP32)
  analogReadResolution(10);  // Match the 0–1023 calibration range.
#endif
}

void loop() {
  if (!sampler.due(millis())) return;
  const auto reading = light.read(analogRead(A0));
  raedam::report(Serial, 260, "LIGHT", stall.update(reading, millis()));
}
