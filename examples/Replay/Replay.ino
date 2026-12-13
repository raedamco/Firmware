// Synthetic readings at virtual 250 ms intervals. No sensor is needed.
#include <RaedamParking.h>
#include <RaedamArduino.h>

const uint16_t echoes[] = {
  12000, 12000, 12000,  // open
  4000, 4000, 4000,     // occupied
  6100,                 // deadband
  0, 0, 0,              // lost echo
  12000, 12000, 12000   // recovered
};
raedam::Tracker stall;
raedam::Sampler replay(5000);

void setup() { Serial.begin(115200); }

void loop() {
  if (!replay.due(millis())) return;
  stall.reset();
  for (uint8_t i = 0; i < sizeof(echoes) / sizeof(echoes[0]); ++i) {
    const auto sample = raedam::Range().echo(echoes[i]);
    const auto state = stall.update(sample, i * 250UL);
    Serial.print(i);
    Serial.print(' ');
    Serial.println(raedam::stateName(state));
  }
  Serial.println("DONE");
}
