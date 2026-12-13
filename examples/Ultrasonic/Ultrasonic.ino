// Confirm echo voltage is compatible with your board. See docs/arduino.md.
#include <RaedamParking.h>
#include <RaedamArduino.h>

raedam::EchoPins sensor(4, 5);  // trigger, echo
raedam::Range thresholds(100, 110);
raedam::Tracker stall;
raedam::Sampler sampler;

void setup() {
  Serial.begin(115200);
  sensor.begin();
}

void loop() {
  if (!sampler.due(millis())) return;
  const auto reading = thresholds.echo(sensor.pulse());
  raedam::report(Serial, 260, "ECHO", stall.update(reading, millis()));
}
