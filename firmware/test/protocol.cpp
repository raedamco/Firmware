#include <cassert>
#include <cmath>
#include <cstring>
#include "../src/protocol.h"

int main() {
  using namespace raedam;
  const auto sample = encode(260, 4000);
  const auto hex = toHex(sample);
  assert(strcmp(hex.data(), "04010000a00f0000") == 0);
  assert(std::abs(distanceCm(4000) - 68.6f) < 0.0001f);
  Packet copy{};
  assert(fromHex(hex.data(), 16, copy));
  assert(copy == sample);
  assert(!fromHex(hex.data(), 15, copy));
  assert(!fromHex("04010000a00f000Z", 16, copy));
}
