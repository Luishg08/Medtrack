// ============================================================================
// MEDTRACK 360 - Prueba individual: BUZZER DE ALARMA (GPIO 16)
// ============================================================================
// Aislamiento: SOLO configura y controla el GPIO 16. Ningún servo ni sensor
// se inicializa o altera.
// Al arrancar emite 2 pitidos cortos de verificación y queda en silencio.
//
// Comandos en Monitor Serial (115200 baud):
//   '1' -> 1 pitido corto (200 ms)
//   '2' -> Patrón de alarma intermitente (3 segundos, igual al firmware principal)
//   '3' -> Encendido fijo durante 1 segundo
//   '0' -> Silenciar inmediatamente
// ============================================================================

#include <Arduino.h>

static const int PIN_BUZZER = 16;
static const bool BUZZER_ACTIVE_HIGH = true;

static bool alarmPattern = false;
static bool buzzerState = false;
static unsigned long patternStart = 0;
static unsigned long lastBeepToggle = 0;

static void writeBuzzer(bool on) {
  buzzerState = on;
  digitalWrite(PIN_BUZZER, (on == BUZZER_ACTIVE_HIGH) ? HIGH : LOW);
}

void setup() {
  Serial.begin(115200);
  pinMode(PIN_BUZZER, OUTPUT);
  writeBuzzer(false);
  delay(300);

  Serial.println("\n=== TEST INDIVIDUAL: BUZZER (GPIO 16) ===");
  Serial.println("Solo se controla GPIO 16. Los demas componentes permanecen intactos.");
  Serial.println("Emitiendo 2 pitidos cortos de prueba...");

  for (int i = 0; i < 2; i++) {
    writeBuzzer(true);
    delay(150);
    writeBuzzer(false);
    delay(150);
  }

  Serial.println("Listo. Envia por Monitor Serial:");
  Serial.println("  1 = Pitido corto | 2 = Alarma intermitente (3 s) | 3 = Tono 1 s | 0 = Silencio");
}

void loop() {
  while (Serial.available()) {
    char c = (char)Serial.read();
    if (c == '1') {
      alarmPattern = false;
      Serial.println("[BUZZER] Pitido corto (200 ms)");
      writeBuzzer(true);
      delay(200);
      writeBuzzer(false);
    } else if (c == '2') {
      Serial.println("[BUZZER] Iniciando patron de alarma intermitente (3 s)...");
      alarmPattern = true;
      patternStart = millis();
      lastBeepToggle = millis();
      writeBuzzer(true);
    } else if (c == '3') {
      alarmPattern = false;
      Serial.println("[BUZZER] Tono continuo (1 s)");
      writeBuzzer(true);
      delay(1000);
      writeBuzzer(false);
    } else if (c == '0') {
      alarmPattern = false;
      writeBuzzer(false);
      Serial.println("[BUZZER] Silenciado.");
    }
  }

  if (alarmPattern) {
    unsigned long now = millis();
    if (now - patternStart >= 3000UL) {
      alarmPattern = false;
      writeBuzzer(false);
      Serial.println("[BUZZER] Fin del patron de alarma.");
    } else if (now - lastBeepToggle >= 250UL) {
      lastBeepToggle = now;
      writeBuzzer(!buzzerState);
    }
  }
}
