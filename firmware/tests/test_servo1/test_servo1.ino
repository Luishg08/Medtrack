// ============================================================================
// MEDTRACK 360 - Prueba individual: SERVO 1 (Empujador / Alimentación - GPIO 25)
// ============================================================================
// Aislamiento: SOLO configura y controla el GPIO 25. Todos los demás pines del
// ESP32 permanecen sin tocar (alta impedancia), sin afectar otros servos,
// sensores ni el buzzer conectados en la maqueta.
//
// Ángulos: 120° = en reposo | 0° = abierto (empuja el medicamento a la banda)
// Uso en Monitor Serial (115200 baud, con "Newline" al enviar):
//   - Escribe un número de 0 a 180 (ej. 0, 120) para mover a ese ángulo fijo.
//   - Escribe 'a' para activar/pausar el barrido automático (120° <-> 0°).
// ============================================================================

#include <Arduino.h>
#include <ESP32Servo.h>

static const int PIN_SERVO1 = 25;
static const int REST_ANGLE = 120;
static const int OPEN_ANGLE = 0;

static Servo servo1;
static bool autoSweep = true;
static bool isOpen = false;
static unsigned long lastToggle = 0;

void setup() {
  Serial.begin(115200);
  delay(300);
  Serial.println("\n=== TEST INDIVIDUAL: SERVO 1 (Empujador a banda - GPIO 25) ===");
  Serial.println("Angulos configurados: 120 grados = REPOSO | 0 grados = ABIERTO");
  Serial.println("Comandos Serial: [0..180] = angulo manual | 'a' = alternar modo automatico");

  ESP32PWM::allocateTimer(0);
  servo1.setPeriodHertz(50);
  servo1.attach(PIN_SERVO1, 500, 2400);
  servo1.write(REST_ANGLE);
  Serial.printf("[SERVO 1] Posicion inicial (REPOSO): %d grados\n", REST_ANGLE);
}

void loop() {
  if (Serial.available()) {
    String cmd = Serial.readStringUntil('\n');
    cmd.trim();
    if (cmd.equalsIgnoreCase("a")) {
      autoSweep = !autoSweep;
      Serial.printf("[SERVO 1] Barrido automatico: %s\n", autoSweep ? "ACTIVO" : "PAUSADO (modo manual)");
    } else if (cmd.length() > 0) {
      int ang = cmd.toInt();
      if ((ang > 0 || cmd == "0") && ang >= 0 && ang <= 180) {
        autoSweep = false;
        servo1.write(ang);
        Serial.printf("[SERVO 1] Movido manualmente a %d grados (modo auto pausado)\n", ang);
      }
    }
  }

  if (autoSweep && millis() - lastToggle >= 2500UL) {
    lastToggle = millis();
    isOpen = !isOpen;
    int target = isOpen ? OPEN_ANGLE : REST_ANGLE;
    servo1.write(target);
    Serial.printf("[SERVO 1 - GPIO 25] -> %d grados (%s)\n", target, isOpen ? "ABIERTO" : "REPOSO");
  }
}
