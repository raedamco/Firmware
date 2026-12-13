#include "../../src/RaedamParking.h"

#include <cassert>
#include <cmath>
#include <cstdio>
#include <cstring>

using namespace raedam;

void distances() {
  Range sensor;
  assert(sensor.distance(1.99f) == Evidence::Invalid);
  assert(sensor.distance(2) == Evidence::Occupied);
  assert(sensor.distance(100) == Evidence::Occupied);
  assert(sensor.distance(100.1f) == Evidence::Hold);
  assert(sensor.distance(109.9f) == Evidence::Hold);
  assert(sensor.distance(110) == Evidence::Open);
  assert(sensor.distance(400) == Evidence::Open);
  assert(sensor.distance(400.1f) == Evidence::Invalid);
  assert(sensor.distance(NAN) == Evidence::Invalid);
  assert(sensor.distance(INFINITY) == Evidence::Invalid);
  assert(Range(100, 100).distance(50) == Evidence::Invalid);
  assert(Range(100, 90).distance(50) == Evidence::Invalid);
  assert(Range(35, 45, 3, 100).distance(40) == Evidence::Hold);
  assert(sensor.echo(4000) == Evidence::Occupied);
  assert(sensor.echo(6100) == Evidence::Hold);
  assert(sensor.echo(12000) == Evidence::Open);
  assert(sensor.echo(0) == Evidence::Invalid);
  assert(sensor.echo(UINT32_MAX) == Evidence::Invalid);
  // Sweep every possible value in the historical two-byte echo field.
  for (uint32_t us = 0; us <= 65535; ++us) {
    const double cm = us * 0.0343 / 2;
    const Evidence expected = (cm < 2 || cm > 400) ? Evidence::Invalid :
      cm <= 100 ? Evidence::Occupied : cm >= 110 ? Evidence::Open : Evidence::Hold;
    assert(sensor.echo(us) == expected);
  }
}

void analog() {
  const Analog falling(800, 300), rising(300, 800);
  assert(falling.read(-1) == Evidence::Invalid);
  assert(falling.read(1024) == Evidence::Invalid);
  assert(falling.score(1023) == 0);
  assert(falling.score(0) == 1);
  assert(falling.read(500) == Evidence::Occupied);
  assert(falling.read(600) == Evidence::Open);
  assert(falling.read(550) == Evidence::Hold);
  assert(!Analog(500, 500).valid());
  assert(!Analog(500, 549).valid());
  assert(Analog(500, 550).valid());
  assert(!Analog(1024, 0).valid());
  assert(Analog(0, 65535, 65535).read(65535) == Evidence::Occupied);
  assert(Analog(4095, 100, 4095).read(100) == Evidence::Occupied);
  for (int value = 0; value <= 1023; ++value) {
    assert(falling.read(value) == (value <= 500 ? Evidence::Occupied :
      value >= 600 ? Evidence::Open : Evidence::Hold));
    assert(rising.read(value) == (value >= 600 ? Evidence::Occupied :
      value <= 500 ? Evidence::Open : Evidence::Hold));
  }
}

void references() {
  Reference freeWindow, covered;
  Analog calibration(0, 0);
  for (int i = 0; i < 31; ++i) {
    assert(freeWindow.add(800));
    assert(covered.add(300));
  }
  assert(!freeWindow.calibrate(covered, calibration));
  assert(freeWindow.add(799) && covered.add(301));
  assert(freeWindow.calibrate(covered, calibration));
  assert(calibration.empty == 800 && calibration.parked == 300);
  assert(covered.calibrate(freeWindow, calibration));
  assert(calibration.empty == 300 && calibration.parked == 800);
  assert(covered.add(780));  // Outlier overlaps the empty window.
  assert(!covered.calibrate(freeWindow, calibration));
  assert(calibration.empty == 300 && calibration.parked == 800);
  covered.reset();
  assert(!covered.add(1024));
  assert(!covered.add(0));
  covered.reset();
  assert(covered.add(0));
  Reference full(65535);
  for (uint32_t i = 0; i < 65535; ++i) assert(full.add(65535));
  assert(!full.add(65535) && full.mean() == 65535);
}

void fusion() {
  assert(digital(0) == Evidence::Occupied);
  assert(digital(1) == Evidence::Open);
  assert(digital(0, false) == Evidence::Open);
  assert(digital(1, false) == Evidence::Occupied);
  assert(digital(-1) == Evidence::Invalid);
  assert(agree(Evidence::Open, Evidence::Open) == Evidence::Open);
  assert(agree(Evidence::Hold, Evidence::Hold) == Evidence::Hold);
  assert(agree(Evidence::Hold, Evidence::Occupied) == Evidence::Invalid);
  assert(agree(Evidence::Open, Evidence::Occupied) == Evidence::Invalid);
  assert(agree(Evidence::Invalid, Evidence::Occupied) == Evidence::Invalid);
}

void transitions() {
  Tracker stall;
  assert(stall.state() == State::Unknown);
  assert(stall.update(Evidence::Open, 0) == State::Unknown);
  assert(stall.update(Evidence::Open, 250) == State::Unknown);
  assert(stall.update(Evidence::Open, 500) == State::Open);
  stall.update(Evidence::Occupied, 750);
  stall.update(Evidence::Occupied, 1000);
  assert(stall.pending() == 2);
  assert(stall.update(Evidence::Invalid, 1250) == State::Open);
  assert(stall.pending() == 0 && stall.failures() == 1);
  assert(stall.update(Evidence::Occupied, 1500) == State::Open);
  assert(stall.failures() == 0);
  assert(stall.update(Evidence::Hold, 1750) == State::Open);
  assert(stall.pending() == 0);
  assert(stall.update(Evidence::Occupied, 2000) == State::Open);
  assert(stall.update(Evidence::Occupied, 2250) == State::Open);
  assert(stall.update(Evidence::Occupied, 2500) == State::Occupied);
  assert(stall.update(Evidence::Invalid, 2750) == State::Occupied);
  assert(stall.update(Evidence::Invalid, 3000) == State::Occupied);
  assert(stall.update(Evidence::Invalid, 3250) == State::Unknown);
  assert(std::strcmp(stateName(stall.state()), "UNKNOWN") == 0);
  for (uint32_t t = 3500; t <= 4000; t += 250) stall.update(Evidence::Open, t);
  assert(stall.tick(8999) == State::Open);
  assert(stall.update(Evidence::Open, 9000) == State::Unknown);
  assert(stall.pending() == 1);
  stall.update(Evidence::Hold, 9250);
  assert(stall.pending() == 0);
}

void rollover() {
  const uint32_t boot = UINT32_MAX - 100;
  Sampler sampler;
  assert(sampler.due(boot));
  assert(!sampler.due(boot + 249));
  assert(sampler.due(boot + 250));
  assert(sampler.due(10000));
  assert(!sampler.due(10000));
  Tracker stall(1);
  assert(stall.update(Evidence::Occupied, boot) == State::Occupied);
  assert(stall.tick(boot + 4999) == State::Occupied);
  assert(stall.tick(boot + 5000) == State::Unknown);
  Tracker maximum(255,255);
  for (uint32_t i = 0; i < 254; ++i) maximum.update(Evidence::Open, i);
  assert(maximum.state() == State::Unknown);
  assert(maximum.update(Evidence::Open, 254) == State::Open);
  for (uint32_t i = 0; i < 254; ++i) maximum.update(Evidence::Invalid, 255 + i);
  assert(maximum.state() == State::Open);
  assert(maximum.update(Evidence::Invalid, 509) == State::Unknown);
}

int main() {
  distances();
  analog();
  references();
  fusion();
  transitions();
  rollover();
  std::puts("6 sensor suites passed, including every 16-bit echo and 10-bit ADC code");
}
