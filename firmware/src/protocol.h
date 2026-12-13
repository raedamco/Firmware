#pragma once

#include <array>
#include <cstddef>
#include <cstdint>
#include "../../src/RaedamParking.h"

namespace raedam {
using Packet = std::array<uint8_t, 8>;

inline float distanceCm(uint32_t echoUs) { return echoToCm(echoUs); }

// The wire format is explicitly little-endian, independent of CPU alignment.
inline Packet encode(uint32_t sensorId, uint32_t echoUs) {
  Packet bytes{};
  for (unsigned i = 0; i < 4; ++i) {
    bytes[i] = static_cast<uint8_t>(sensorId >> (8 * i));
    bytes[i + 4] = static_cast<uint8_t>(echoUs >> (8 * i));
  }
  return bytes;
}

// Mesh messages are text. Sending a C string with embedded NULs drops bytes.
inline std::array<char, 17> toHex(const Packet &packet) {
  constexpr char digits[] = "0123456789abcdef";
  std::array<char, 17> text{};
  for (size_t i = 0; i < packet.size(); ++i) {
    text[2 * i] = digits[packet[i] >> 4];
    text[2 * i + 1] = digits[packet[i] & 0xf];
  }
  return text;
}

inline bool fromHex(const char *text, size_t size, Packet &packet) {
  if (size != 16 || !text) return false;
  for (size_t i = 0; i < size; ++i) {
    const char ch = text[i];
    uint8_t digit;
    if (ch >= '0' && ch <= '9') digit = ch - '0';
    else if (ch >= 'a' && ch <= 'f') digit = ch - 'a' + 10;
    else return false;
    if (i % 2 == 0) packet[i / 2] = digit << 4;
    else packet[i / 2] |= digit;
  }
  return true;
}
}  // namespace raedam
