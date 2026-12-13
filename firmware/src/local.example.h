#pragma once

// Copy to raedam.local.h and edit for a private bench network. Blank settings leave
// radios off. Never check raedam.local.h or compiled images into source control.
constexpr uint32_t sensorId = 8;
constexpr uint32_t sampleIntervalMs = 60 * 1000UL;
constexpr char networkName[] = "";
constexpr char networkPassphrase[] = "";
constexpr char udpHost[] = "";
constexpr uint16_t udpPort = 15000;
constexpr char blePeer[] = "";
constexpr char bleServiceId[] = "";
constexpr char bleCharacteristicId[] = "";
