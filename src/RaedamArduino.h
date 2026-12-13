#pragma once
#include <Arduino.h>
#include "RaedamParking.h"

namespace raedam {
class EchoPins {
 public:
  EchoPins(uint8_t trigger, uint8_t echo) : trigger_(trigger), echo_(echo) {}
  void begin() const {
    pinMode(trigger_, OUTPUT);
    digitalWrite(trigger_, LOW);
    pinMode(echo_, INPUT);
  }
  uint32_t pulse() const {
    digitalWrite(trigger_, LOW);
    delayMicroseconds(2);
    digitalWrite(trigger_, HIGH);
    delayMicroseconds(10);
    digitalWrite(trigger_, LOW);
    return pulseIn(echo_, HIGH, 30000UL);
  }
 private:
  uint8_t trigger_, echo_;
};

// Every line represents one confirmed or unknown state. No credential or
// radio is required to run a portable example in the serial monitor.
inline void report(Print& out, uint32_t id, const char* source, State state) {
  out.print("R1,");
  out.print(static_cast<unsigned long>(id));
  out.print(',');
  out.print(source);
  out.print(',');
  out.println(stateName(state));
}
}  // namespace raedam
