#pragma once
#include <stdint.h>

// The classification core runs on the host and on Arduino, with no heap,
// platform headers, global clock or hardware dependency.
namespace raedam {
enum class State : uint8_t { Unknown, Open, Occupied };
enum class Evidence : uint8_t { Invalid, Hold, Open, Occupied };

inline const char* stateName(State state) {
  return state == State::Open ? "OPEN" :
         state == State::Occupied ? "OCCUPIED" : "UNKNOWN";
}

inline float echoToCm(uint32_t echoUs) { return echoUs * 0.0343f / 2.0f; }

// A shorter path means a closer target. Deadband samples are valid but
// cannot confirm a transition. Defaults are prototype values, not calibration.
struct Range {
  float enterCm, exitCm, minimumCm, maximumCm;
  Range(float enter = 100, float exit = 110, float low = 2, float high = 400)
    : enterCm(enter), exitCm(exit), minimumCm(low), maximumCm(high) {}

  Evidence distance(float cm) const {
    // Positive comparisons also reject NaN.
    if (!(minimumCm > 0 && minimumCm <= enterCm && enterCm < exitCm &&
          exitCm <= maximumCm && cm >= minimumCm && cm <= maximumCm)) {
      return Evidence::Invalid;
    }
    if (cm <= enterCm) return Evidence::Occupied;
    if (cm >= exitCm) return Evidence::Open;
    return Evidence::Hold;
  }

  Evidence echo(uint32_t microseconds) const {
    return microseconds == 0 ? Evidence::Invalid : distance(echoToCm(microseconds));
  }
};

// Analog calibration uses native ADC counts. The two reference levels may
// be in either order. Use the board's maximum ADC count, not a voltage.
struct Analog {
  uint16_t empty, parked, maximum, minimumSpan;
  Analog(uint16_t emptyLevel, uint16_t parkedLevel, uint16_t adcMax = 1023,
         uint16_t span = 50)
    : empty(emptyLevel), parked(parkedLevel), maximum(adcMax), minimumSpan(span) {}

  bool valid() const {
    const uint16_t span = empty > parked ? empty - parked : parked - empty;
    return empty <= maximum && parked <= maximum && span > 0 && span >= minimumSpan;
  }

  float score(int32_t sample) const {
    if (!valid() || sample < 0 || sample > maximum) return -1.0f;
    const float value = static_cast<float>(sample - empty) /
                        (static_cast<int32_t>(parked) - empty);
    return value < 0 ? 0 : (value > 1 ? 1 : value);
  }

  Evidence read(int32_t sample) const {
    const float value = score(sample);
    if (value < 0) return Evidence::Invalid;
    if (value >= 0.6f) return Evidence::Occupied;
    if (value <= 0.4f) return Evidence::Open;
    return Evidence::Hold;
  }
};

// Collect a bounded reference window at each endpoint. An out-of-range
// conversion poisons the window until reset, rather than skewing its mean.
class Reference {
 public:
  explicit Reference(uint16_t maximum = 1023) : maximum_(maximum) { reset(); }
  void reset() { total_ = count_ = high_ = 0; low_ = maximum_; bad_ = false; }
  bool add(int32_t sample) {
    if (sample < 0 || sample > maximum_) bad_ = true;
    if (bad_ || count_ == UINT16_MAX) return false;
    if (sample < low_) low_ = static_cast<uint16_t>(sample);
    if (sample > high_) high_ = static_cast<uint16_t>(sample);
    total_ += static_cast<uint32_t>(sample);
    ++count_;
    return true;
  }
  uint16_t count() const { return count_; }
  uint16_t mean() const {
    return count_ ? static_cast<uint16_t>((total_ + count_ / 2) / count_) : 0;
  }
  bool calibrate(const Reference& occupied, Analog& out,
                 uint16_t minimumSamples = 32, uint16_t minimumSpan = 50) const {
    if (bad_ || occupied.bad_ || maximum_ != occupied.maximum_ ||
        !count_ || !occupied.count_ || count_ < minimumSamples ||
        occupied.count_ < minimumSamples) return false;
    const Analog candidate(mean(), occupied.mean(), maximum_, minimumSpan);
    // Both observed windows must lie entirely within their respective bands.
    if (!candidate.valid() || candidate.read(low_) != Evidence::Open ||
        candidate.read(high_) != Evidence::Open ||
        candidate.read(occupied.low_) != Evidence::Occupied ||
        candidate.read(occupied.high_) != Evidence::Occupied) return false;
    out = candidate;
    return true;
  }

 private:
  uint32_t total_;
  uint16_t maximum_, count_, low_, high_;
  bool bad_;
};

inline Evidence digital(int level, bool activeLow = true) {
  if (level != 0 && level != 1) return Evidence::Invalid;
  return (level == 0) == activeLow ? Evidence::Occupied : Evidence::Open;
}

// The conservative two-sensor example requires both inputs to agree.
inline Evidence agree(Evidence first, Evidence second) {
  if (first == Evidence::Invalid || second == Evidence::Invalid) return Evidence::Invalid;
  return first == second ? first : Evidence::Invalid;
}

class Tracker {
 public:
  explicit Tracker(uint8_t confirmCount = 3, uint8_t failureCount = 3,
                   uint32_t staleMs = 5000)
    : confirmations_(confirmCount ? confirmCount : 1),
      failureLimit_(failureCount ? failureCount : 1),
      timeout_(staleMs ? staleMs : 1) { reset(); }

  void reset() {
    state_ = candidate_ = State::Unknown;
    hasValid_ = false;
    lastValid_ = 0;
    pending_ = failed_ = 0;
  }

  State tick(uint32_t now) {
    if (hasValid_ && now - lastValid_ >= timeout_) reset();
    return state_;
  }

  State update(Evidence sample, uint32_t now) {
    tick(now);
    if (sample == Evidence::Invalid) {
      pending_ = 0;
      if (++failed_ >= failureLimit_) reset();
      return state_;
    }
    hasValid_ = true;
    lastValid_ = now;
    failed_ = 0;
    if (sample == Evidence::Hold) {
      pending_ = 0;
      return state_;
    }
    const State observed = sample == Evidence::Open ? State::Open : State::Occupied;
    if (observed == state_) {
      pending_ = 0;
      return state_;
    }
    if (candidate_ != observed) {
      candidate_ = observed;
      pending_ = 0;
    }
    if (++pending_ >= confirmations_) {
      state_ = observed;
      pending_ = 0;
    }
    return state_;
  }

  State state() const { return state_; }
  uint8_t pending() const { return pending_; }
  uint8_t failures() const { return failed_; }

 private:
  State state_, candidate_;
  uint8_t confirmations_, failureLimit_, pending_, failed_;
  uint32_t timeout_, lastValid_;
  bool hasValid_;
};

// Sample once on startup, then at most once per interval. A delayed loop
// cannot turn a single physical sample into a burst of repeated votes.
class Sampler {
 public:
  explicit Sampler(uint32_t intervalMs = 250)
    : period_(intervalMs ? intervalMs : 1), last_(0), started_(false) {}
  bool due(uint32_t now) {
    if (started_ && now - last_ < period_) return false;
    last_ = now;
    started_ = true;
    return true;
  }
 private:
  uint32_t period_, last_;
  bool started_;
};
}  // namespace raedam
