// ============================================================================
// MEDTRACK 360 - Prueba individual: SENSOR DE MOVIMIENTO PIR (Caja Revisión - GPIO 17)
// ============================================================================
// Aislamiento: SOLO lee GPIO 17 (INPUT). NO acciona el buzzer (GPIO 16) ni los
// servos para probar únicamente el sensor de movimiento sin afectar los demás
// componentes de la maqueta.
// Nota: Los sensores PIR (ej. HC-SR501 / AM312) entregan HIGH (1) al detectar
// movimiento y requieren ~30-60 s de calibración térmica tras encenderse.
// ============================================================================

#include <Arduino.h>

static const int PIN_PIR_REVIEW = 17;
static const bool PIR_ACTIVE_HIGH = false;

static int lastRaw = -1;
static unsigned long triggerStart = 0;
static unsigned long lastPrint = 0;

void setup() {
  Serial.begin(115200);
  delay(300);
  Serial.println("\n=== TEST INDIVIDUAL: SENSOR DE MOVIMIENTO PIR - CAJA REVISION (GPIO 17) ===");
  Serial.println("Solo se lee GPIO 17 (INPUT). El buzzer y los servos NO se tocan en esta prueba.");
  Serial.println("Nota: Si usas HC-SR501 recien encendido, espera ~30 s a que estabilice.");
  pinMode(PIN_PIR_REVIEW, INPUT);
}

void loop() {
  int raw = digitalRead(PIN_PIR_REVIEW);
  bool motion = PIR_ACTIVE_HIGH ? (raw == HIGH) : (raw == LOW);

  if (raw != lastRaw) {
    lastRaw = raw;
    if (motion) {
      triggerStart = millis();
      Serial.printf("[PIR - GPIO 17] >>> MOVIMIENTO DETECTADO EN CAJA DE REVISION (Pin=%d) <<<\n", raw);
    } else {
      unsigned long dur = millis() - triggerStart;
      Serial.printf("[PIR - GPIO 17] Sin movimiento (Pin=%d, pulso duro %lu ms)\n", raw, dur);
    }
  }

  if (millis() - lastPrint >= 2000UL) {
    lastPrint = millis();
    Serial.printf("[PIR - GPIO 17] Estado actual: Pin=%d (%s)\n",
                  raw,
                  motion ? "MOVIMIENTO ACTIVO" : "REPOSO");
  }
  delay(25);
}
