#include <Arduino.h>
#include "protocol.h"
#include "ultrasonic.h"

#if __has_include("raedam.local.h")
#include "raedam.local.h"
#else
#include "local.example.h"
#endif

#if defined(RAEDAM_WIFI)
#include <WiFi.h>
#include <WiFiUdp.h>
WiFiUDP udp;
#else
#include <painlessMesh.h>
painlessMesh mesh;
#endif

#if defined(RAEDAM_GATEWAY)
#include "gateway.h"
#endif

namespace {
Ultrasonic sensor(12, 27);
bool networkEnabled = false;
uint32_t lastSample = 0;
uint32_t nextDelay = sampleIntervalMs;
static_assert(sampleIntervalMs >= 1000, "Use an interval of at least one second");

void setupNetwork() {
  if (!networkName[0] || strlen(networkPassphrase) < 8) return;
#if defined(RAEDAM_WIFI)
  if (!udpHost[0]) return;
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(networkName, networkPassphrase);
#else
  mesh.init(networkName, networkPassphrase, 5555);
#if defined(RAEDAM_GATEWAY)
  gateway::begin();
  mesh.onReceive([](uint32_t, String &text) {
    raedam::Packet packet;
    if (raedam::fromHex(text.c_str(), text.length(), packet)) gateway::send(packet);
  });
#endif
#endif
  networkEnabled = true;
}

bool publish(raedam::Packet &packet) {
  if (!networkEnabled) return false;
#if defined(RAEDAM_WIFI)
  if (WiFi.status() != WL_CONNECTED || !udp.beginPacket(udpHost, udpPort)) return false;
  if (udp.write(packet.data(), packet.size()) != packet.size()) return false;
  return udp.endPacket() == 1;
#elif defined(RAEDAM_MESH)
  String text(raedam::toHex(packet).data());
  return mesh.sendBroadcast(text);
#elif defined(RAEDAM_GATEWAY)
  return gateway::send(packet);
#endif
}
}  // namespace

void setup() {
  Serial.begin(115200);
  sensor.begin();
  setupNetwork();
  if (!networkEnabled) Serial.println("Bench mode: serial output only");
  lastSample = millis() - sampleIntervalMs;
}

void loop() {
#if !defined(RAEDAM_WIFI)
  if (networkEnabled) mesh.update();
#endif
#if defined(RAEDAM_GATEWAY)
  if (networkEnabled) gateway::update();
#endif
  const uint32_t now = millis();
  if (now - lastSample >= nextDelay) {
    lastSample = now;
    nextDelay = sampleIntervalMs;
    if (sensor.measure()) {
      const auto echoUs = sensor.getEchoTime();
      auto packet = raedam::encode(sensorId, echoUs);
      const bool sent = publish(packet);
      // A board may still be joining Wi-Fi during the first sample.
      if (networkEnabled && !sent && nextDelay > 5000) nextDelay = 5000;
      Serial.printf("Sensor %u | %u us | %.1f cm | %s | %s\n",
                    static_cast<unsigned>(sensorId), static_cast<unsigned>(echoUs),
                    sensor.getLastDistanceCm(), sensor.isOccupied() ? "occupied" : "open",
                    sent ? "sent" : "local only");
    } else {
      Serial.println("No valid echo. Skipped reading.");
    }
  }
  delay(5);
}
