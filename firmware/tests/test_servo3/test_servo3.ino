// ============================================================================
// MEDTRACK 360 - Prueba individual: SERVO 3 (Compuerta Habitación 2 - GPIO 27)
// ============================================================================
// Aislamiento: SOLO configura y controla el GPIO 27. Los demás componentes
// (Servo 1, Servo 2, Buzzer, RFID, sensores) no reciben ninguna señal.
//
// Ángulos: 45° = en reposo | 0° = abierto
// Uso en Monitor Serial (115200 baud, con "Newline"):
//   - Escribe un número de 0 a 180 (ej. 0, 45) para fijar un ángulo manual.
//   - Escribe 'a' para activar/pausar el barrido automático (45° <-> 0°).
// ============================================================================

#include <Arduino.h>
#include <ESP32Servo.h>

static const int PIN_SERVO3 = 27;
static const int REST_ANGLE = 50;
static const int OPEN_ANGLE = 15;

static Servo servo3;
static bool autoSweep = true;
static bool isOpen = false;
static unsigned long lastToggle = 0;

void setup() {
  Serial.begin(115200);
  delay(300);
  Serial.println("\n=== TEST INDIVIDUAL: SERVO 3 (Compuerta Habitación 2 - GPIO 27) ===");
  Serial.println("Angulos configurados: 45 grados = REPOSO | 0 grados = ABIERTO");
  Serial.println("Comandos Serial: [0..180] = angulo manual | 'a' = alternar modo automatico");

  ESP32PWM::allocateTimer(0);
  servo3.setPeriodHertz(50);
  servo3.attach(PIN_SERVO3, 500, 2400);
  servo3.write(REST_ANGLE);
  Serial.printf("[SERVO 3] Posicion inicial (REPOSO): %d grados\n", REST_ANGLE);
}

void loop() {
  if (Serial.available()) {
    String cmd = Serial.readStringUntil('\n');
    cmd.trim();
    if (cmd.equalsIgnoreCase("a")) {
      autoSweep = !autoSweep;
      Serial.printf("[SERVO 3] Barrido automatico: %s\n", autoSweep ? "ACTIVO" : "PAUSADO (modo manual)");
    } else if (cmd.length() > 0) {
      int ang = cmd.toInt();
      if ((ang > 0 || cmd == "0") && ang >= 0 && ang <= 180) {
        autoSweep = false;
        servo3.write(ang);
        Serial.printf("[SERVO 3] Movido manualmente a %d grados (modo auto pausado)\n", ang);
      }
    }
  }

  if (autoSweep && millis() - lastToggle >= 2500UL) {
    lastToggle = millis();
    isOpen = !isOpen;
    int target = isOpen ? OPEN_ANGLE : REST_ANGLE;
    servo3.write(target);
    Serial.printf("[SERVO 3 - GPIO 27] -> %d grados (%s)\n", target, isOpen ? "ABIERTO" : "REPOSO");
  }
}
