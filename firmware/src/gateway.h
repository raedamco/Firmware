#pragma once

#include <BLE.h>
#include "protocol.h"

// Connect only to a configured peripheral. No local device inventory is kept.
namespace gateway {
BLEClient client;
BLERemoteCharacteristic output;
uint32_t lastAttempt = 0;
constexpr uint32_t retryMs = 30000;

void begin() {
  if (!blePeer[0] || !bleServiceId[0] || !bleCharacteristicId[0]) return;
  if (!BLE.begin("Raedam relay")) return;
  client = BLE.createClient();
  lastAttempt = millis() - retryMs;
}

void update() {
  if (!client || client.isConnected() || millis() - lastAttempt < retryMs) return;
  output = BLERemoteCharacteristic();
  lastAttempt = millis();
  if (!client.connect(BTAddress(blePeer))) return;
  auto service = client.getService(BLEUUID(bleServiceId));
  if (service) output = service.getCharacteristic(BLEUUID(bleCharacteristicId));
  if (!output || !output.canWrite()) {
    output = BLERemoteCharacteristic();
    client.disconnect();
  }
}

bool send(const raedam::Packet &packet) {
  if (!output || !client.isConnected()) return false;
  return static_cast<bool>(output.writeValue(packet.data(), packet.size(), true));
}
}  // namespace gateway
