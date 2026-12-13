// Use a contact to ground or an active-low digital output compatible with INPUT_PULLUP.
#include <RaedamParking.h>
#include <RaedamArduino.h>

const uint8_t signalPin = 2;
raedam::Tracker stall;
raedam::Sampler sampler;

void setup() {
  Serial.begin(115200);
  pinMode(signalPin, INPUT_PULLUP);
}

void loop() {
  if (!sampler.due(millis())) return;
  const auto reading = raedam::digital(digitalRead(signalPin), true);
  raedam::report(Serial, 260, "DIGITAL", stall.update(reading, millis()));
}
