// Serial commands: e = start empty window, p = start parked window.
#include <RaedamParking.h>
#include <RaedamArduino.h>

const uint16_t adcMax = 1023;
raedam::Reference emptyWindow(adcMax), parkedWindow(adcMax);
raedam::Reference* active = nullptr;
raedam::Sampler sampler(100);

void setup() {
  Serial.begin(115200);
#if defined(ARDUINO_ARCH_ESP32)
  analogReadResolution(10);  // Match the 0–1023 calibration range.
#endif
  Serial.println("Send e for empty, then p for parked.");
}

void loop() {
  if (Serial.available()) {
    const int key = Serial.read();
    if (key == 'e' || key == 'p') {
      active = key == 'e' ? &emptyWindow : &parkedWindow;
      if (key == 'e') parkedWindow.reset();
      active->reset();
      Serial.println("Sampling 32 readings. Hold the scene steady.");
    }
  }
  if (!active || !sampler.due(millis())) return;
  if (!active->add(analogRead(A0))) {
    Serial.println("Invalid reading. Check ADC range and retry.");
    active = nullptr;
    return;
  }
  if (active->count() < 32) return;
  Serial.print("Mean ADC count: ");
  Serial.println(active->mean());
  active = nullptr;
  if (!parkedWindow.count()) {
    Serial.println("Cover the sensor with the target and send p.");
    return;
  }
  raedam::Analog limits(0, 0);
  if (!emptyWindow.calibrate(parkedWindow, limits)) {
    Serial.println("Insufficient separation or unstable light. Restart with e.");
    return;
  }
  Serial.print("raedam::Analog light(");
  Serial.print(limits.empty);
  Serial.print(", ");
  Serial.print(limits.parked);
  Serial.print(", ");
  Serial.print(limits.maximum);
  Serial.println(");");
}
