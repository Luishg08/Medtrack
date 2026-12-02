// ============================================================================
// MEDTRACK 360 - Prueba individual: SENSOR ULTRASÓNICO HC-SR04
// Pines: TRIG = GPIO 32 | ECHO = GPIO 33 (¡Usar divisor de voltaje a 3.3V en ECHO!)
// ============================================================================
// Aislamiento: SOLO configura GPIO 32 (OUTPUT) y GPIO 33 (INPUT). Los demás
// componentes de la maqueta no reciben señales.
// ============================================================================

#include <Arduino.h>

static const int PIN_TRIG = 33;
static const int PIN_ECHO = 32;
static const float DETECT_THRESHOLD_CM = 8.0f;
static const unsigned long ECHO_TIMEOUT_US = 25000UL;

static unsigned long lastMeasure = 0;

void setup() {
  Serial.begin(115200);
  delay(300);
  Serial.println("\n=== TEST INDIVIDUAL: ULTRASONICO HC-SR04 (TRIG=32, ECHO=33) ===");
  Serial.println("ADVERTENCIA: Si HC-SR04 se alimenta a 5V, usar divisor resistivo a 3.3V en ECHO (GPIO 33).");
  Serial.println("Solo se configuran los pines 32 y 33.");

  pinMode(PIN_TRIG, OUTPUT);
  digitalWrite(PIN_TRIG, LOW);
  pinMode(PIN_ECHO, INPUT);
}

void loop() {
  if (millis() - lastMeasure < 300UL) return;
  lastMeasure = millis();

  digitalWrite(PIN_TRIG, LOW);
  delayMicroseconds(3);
  digitalWrite(PIN_TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(PIN_TRIG, LOW);

  unsigned long durationUs = pulseIn(PIN_ECHO, HIGH, ECHO_TIMEOUT_US);
  if (durationUs == 0) {
    Serial.println("[HC-SR04] Sin eco (fuera de rango > 4m o revisar conexion TRIG/ECHO)");
    return;
  }

  float distCm = (durationUs * 0.0343f) / 2.0f;
  bool detected = distCm < DETECT_THRESHOLD_CM;
  Serial.printf("[HC-SR04] Distancia: %6.1f cm | Estado: %s\n",
                distCm,
                detected ? ">>> PAQUETE DETECTADO (< 15 cm) <<<" : "LIBRE");
}
