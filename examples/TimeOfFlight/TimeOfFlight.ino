// Optional Pololu VL53L0X library and an I2C time-of-flight module.
#include <Wire.h>
#include <VL53L0X.h>
#include <RaedamParking.h>
#include <RaedamArduino.h>

VL53L0X sensor;
raedam::Range thresholds(35, 45, 3, 100);  // short bench range in cm
raedam::Tracker stall;
raedam::Sampler sampler;
raedam::Sampler retry(5000);
bool ready = false;

void setup() {
  Serial.begin(115200);
  Wire.begin();
  sensor.setTimeout(50);
}

void loop() {
  if (!sampler.due(millis())) return;
  if (!ready && retry.due(millis())) ready = sensor.init();
  auto reading = raedam::Evidence::Invalid;
  if (ready) {
    const uint16_t mm = sensor.readRangeSingleMillimeters();
    if (sensor.timeoutOccurred()) ready = false;
    else reading = thresholds.distance(mm / 10.0f);
  }
  raedam::report(Serial, 260, "TOF", stall.update(reading, millis()));
}
