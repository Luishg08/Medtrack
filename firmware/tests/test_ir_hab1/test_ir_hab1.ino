// ============================================================================
// MEDTRACK 360 - Prueba individual: SENSOR INFRARROJO 1 (Caja Habitación 1 - GPIO 34)
// ============================================================================
// Aislamiento: SOLO lee GPIO 34 (pin solo entrada en ESP32). No toca ningún
// otro componente de la maqueta.
// Nota: Los módulos IR típicos (FC-51 / TCRT5000) entregan LOW (0) al detectar
// obstáculo/paquete y HIGH (1) cuando está despejado.
// ============================================================================

#include <Arduino.h>

static const int PIN_IR_ROOM1 = 34;
static const bool IR_ACTIVE_LOW = true;

static int lastRaw = -1;
static unsigned long lastPrint = 0;

void setup() {
  Serial.begin(115200);
  delay(300);
  Serial.println("\n=== TEST INDIVIDUAL: SENSOR INFRARROJO 1 - HABITACION 1 (GPIO 34) ===");
  Serial.println("Solo se lee GPIO 34 (INPUT). Ajusta el potenciometro del modulo IR si es necesario.");
  pinMode(PIN_IR_ROOM1, INPUT);
}

void loop() {
  int raw = digitalRead(PIN_IR_ROOM1);
  bool detected = IR_ACTIVE_LOW ? (raw == LOW) : (raw == HIGH);

  if (raw != lastRaw) {
    lastRaw = raw;
    Serial.printf("[IR HAB 1 - GPIO 34] CAMBIO -> Pin=%d | %s\n",
                  raw,
                  detected ? ">>> PAQUETE EN CAJA HABITACION 1 <<<" : "CAJA DESPEJADA");
  }

  if (millis() - lastPrint >= 1500UL) {
    lastPrint = millis();
    Serial.printf("[IR HAB 1 - GPIO 34] Estado actual: Pin=%d (%s)\n",
                  raw,
                  detected ? "DETECTADO" : "LIBRE");
  }
  delay(20);
}
