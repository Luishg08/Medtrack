// ============================================================================
// MEDTRACK 360 - Firmware Principal de Integración del Montaje (ESP32)
// ============================================================================
// Construido exactamente con los pines, librerías y parámetros de firmware/tests/*
// (sin sensor de movimiento PIR).
//
// FLUJO COMPLETO DEL MONTAJE:
//   1. IDLE (Espera RFID):
//      - Acercas el medicamento al lector RFID RC522 (SS=5, SCK=18, MOSI=23, MISO=19, RST=22).
//   2. TEMP_COUNTDOWN (Cuenta regresiva de medición de temperatura - 3 s):
//      - Al detectar el tag RFID, inicia una cuenta regresiva para medir temperatura y humedad
//        con el DHT11 (GPIO 4) y establece la DECISIÓN:
//          * APROBADO -> Habitación 1 (Servo 2, GPIO 26)
//          * APROBADO -> Habitación 2 (Servo 3, GPIO 27)
//          * RECHAZADO -> Caja de Revisión (ningún servo de compuerta se abre; cae al final)
//   3. PRE_SERVO1_WAIT (Margen de 2 segundos después de la decisión):
//      - Espera 2 segundos exactos tras mostrar la decisión y luego acciona el Servo 1
//        (GPIO 25: pasa de 120° reposo -> 0° abierto para empujar el medicamento a la banda,
//         y tras empujarlo regresa a 120°).
//   4. WAIT_ULTRASONIC (Espera hasta que el ultrasónico HC-SR04 detecte el paquete):
//      - Mide continuamente con el HC-SR04 (TRIG=33, ECHO=32, umbral < 8.0 cm).
//      - Se queda esperando hasta que el ultrasónico detecte el paquete.
//      - En el instante en que el ultrasónico detecta el paquete (< 8.0 cm):
//          * Si la decisión es HABITACIÓN 1 -> indica y acciona Servo 2 (GPIO 26: 45° -> 0°).
//            Pasa a WAIT_IR esperando hasta que el Infrarrojo 1 (GPIO 34, LOW) se active.
//          * Si la decisión es HABITACIÓN 2 -> indica y acciona Servo 3 (GPIO 27: 45° -> 0°).
//            Pasa a WAIT_IR esperando hasta que el Infrarrojo 2 (GPIO 35, LOW) se active.
//          * Si la decisión es REVISIÓN -> indica que ningún servo se abre (Servo 2 y 3 siguen
//            en 45°) para que caiga a la caja de revisión, e inicia la cuenta regresiva de
//            4 segundos (REVIEW_COUNTDOWN) para accionar el Buzzer.
//   5A. WAIT_IR (Si se accionó Servo 2 o Servo 3):
//      - Espera hasta que el sensor infrarrojo de esa habitación (GPIO 34 o GPIO 35) se active.
//      - Cuando se activa el infrarrojo, cierra la compuerta (vuelve a 45°) y termina el ciclo.
//   5B. REVIEW_COUNTDOWN -> ALARM_BUZZER (Si va a Caja de Revisión):
//      - Cuenta regresiva de 4 segundos después de que el ultrasónico detectó el medicamento.
//      - Al terminar los 4 segundos, acciona el Buzzer (GPIO 16) por 3 segundos y termina el ciclo.
//
// COMANDOS ÚTILES EN MONITOR SERIAL (115200 baud) PARA PROBAR EL MONTAJE LOCALMENTE:
//   '1' -> El próximo RFID que pases (aunque no esté registrado) irá a HABITACIÓN 1 (Servo 2)
//   '2' -> El próximo RFID que pases irá a HABITACIÓN 2 (Servo 3)
//   'r' -> El próximo RFID que pases será RECHAZADO -> CAJA DE REVISIÓN (4s -> Buzzer)
//   'a' -> Modo automático por UID / temperatura (y si el UID es nuevo, rota Hab 1 -> Hab 2 -> Revisión)
//   's' -> Ver estado actual de todos los sensores en vivo
//   'x' -> Cancelar/reiniciar el ciclo actual y volver a esperar RFID (todos los servos a reposo)
// ============================================================================

#include <Arduino.h>
#include <SPI.h>
#include <MFRC522.h>
#include <ESP32Servo.h>
#include <DHT.h>
#include <ArduinoJson.h>
#include "config.h"

#if USE_WIFI
#include <WiFi.h>
#include <HTTPClient.h>
#endif

// ======================= Estados del flujo =======================
enum State {
  ST_IDLE,             // 1. Esperando tarjeta RFID
  ST_TEMP_COUNTDOWN,   // 2. Cuenta regresiva para medir DHT11 y tomar decisión
  ST_PRE_SERVO1,       // 3. Margen de 2 s después de la decisión antes de accionar Servo 1
  ST_WAIT_ULTRASONIC,  // 4. Servo 1 accionado; esperando a que el HC-SR04 (< 8 cm) detecte el paquete
  ST_WAIT_IR,          // 5A. Servo 2 o 3 abierto; esperando hasta que el IR de esa habitación se active
  ST_REVIEW_COUNTDOWN, // 5B. Ultrasónico detectó paquete rechazado; cuenta regresiva de 4 s
  ST_ALARM_BUZZER      // 5C. Buzzer sonando en caja de revisión
};

static const char* STATE_NAMES[] = {
  "IDLE",
  "INSPECTION",
  "DECISION",
  "DISPATCH",
  "DISPATCH",
  "ALARM",
  "ALARM"
};

static const char* STATE_LABELS_LOCAL[] = {
  "ESPERANDO_RFID",
  "CUENTA_REGRESIVA_TEMPERATURA",
  "MARGEN_2S_ANTES_DE_SERVO1",
  "ESPERANDO_ULTRASONICO",
  "ESPERANDO_INFRARROJO_CAJA",
  "CUENTA_REGRESIVA_4S_REVISION",
  "BUZZER_REVISION_ACTIVO"
};

struct TagInfo {
  char uid[24];
  char name[32];
  float temp, tempTol;
  int room;
  bool requested;
};

static TagInfo tags[MAX_TAGS];
static int tagCount = 0;
static const TagInfo DEMO[] = {DEMO_TAGS};

static State state = ST_IDLE;
static unsigned long stateStart = 0;
static unsigned long cycleEndedAt = 0;
static bool paused = false;
static int lastPrintedSec = -1;

// Modo de prueba forzado desde Monitor Serial:
// 0 = Automático (según tag/temperatura; si el tag no está en la tabla, rota Hab 1 -> Hab 2 -> Revisión)
// 1 = Forzar Habitación 1 (Servo 2)
// 2 = Forzar Habitación 2 (Servo 3)
// 3 = Forzar Rechazo / Caja de Revisión (4s -> Buzzer)
static int localTestOverride = 0;
static int unknownTagCycle = 0;

// Paquete actual
static char curTag[24] = "";
static char curName[32] = "";
static bool hasTag = false;
static int curIdx = -1;
static float curTemp = 0, curHum = 0;
static bool decOk = false;
static const char* decReason = nullptr;
static int decRoom = 0;  // 1 = Hab.1 (Servo 2), 2 = Hab.2 (Servo 3), 0 = Revisión (ninguno)
static char expectedTag[24] = "";

// Seguimiento del ciclo
static bool servo1Pushed = false;
static bool servo1Returned = false;
static unsigned long servo1PushAt = 0;
static bool gateOpened = false;
static bool irSeen = false;
static unsigned long irSeenAt = 0;
static unsigned long countdownStart = 0;
static unsigned long buzzerStart = 0;

// Sensores
static float distanceCm = 400.0f;
static int usHits = 0;
static float tempC = DEFAULT_TARGET_TEMP_C;
static float humidity = 55.0f;
static bool dhtOk = false;
static bool irRoom[2] = {false, false};
// Filtro de ancho de pulso para los IR (GPIO 34 y 35 no tienen pull-up interno y una
// interrupcion por flanco cruda se dispara con picos EMI de microsegundos al mover los servos).
// Exigir IR_CONFIRM_MS (25 ms) continuos en LOW captura cajas rapidas pero rechaza 100% el EMI.
static unsigned long irActiveSince[2] = {0, 0};
static bool irConfirmed[2] = {false, false};
static unsigned long lastServoMoveAt = 0;

// Hardware (idéntico a firmware/tests/*)
static MFRC522 rfid(PIN_RFID_SS, PIN_RFID_RST);
static DHT dht(PIN_DHT, DHT_TYPE);
static Servo servos[3];
static const int SERVO_PINS[3] = {PIN_SERVO1, PIN_SERVO2, PIN_SERVO3};
static const int REST_ANG[3] = SERVO_REST_ANGLES;
static const int OPEN_ANG[3] = SERVO_OPEN_ANGLES;
static int servoAngle[3] = SERVO_REST_ANGLES;
static unsigned long servoDetachAt[3] = {0, 0, 0};
static bool rfidPresent = false;

// Buzzer
static bool buzzerOn = false;
static unsigned long buzzerToggle = 0;
static bool buzzerPhys = false;
static unsigned long buzzerBeepUntil = 0;  // Pitido corto no bloqueante al detectar medicamento por RFID

// Timers
static unsigned long tDist = 0, tDht = 0, tTele = 0, tRfid = 0, tRfidRefresh = 0, tWifiTele = 0, tBox = 0;

// ======================= Wi-Fi (opcional, desactivado con USE_WIFI=0) =======================
struct Msg { char b[520]; };
struct CmdMsg { char b[260]; };
static QueueHandle_t txQueue = nullptr;
static QueueHandle_t rxQueue = nullptr;
static volatile bool wifiUp = false;

// ======================= Utilidades de impresión =======================
static void localBanner(const char* fmt, ...) {
  char buf[240];
  va_list ap;
  va_start(ap, fmt);
  vsnprintf(buf, sizeof(buf), fmt, ap);
  va_end(ap);
#if STANDALONE_LOCAL_MODE
  Serial.println(buf);
#else
  Serial.print("# ");
  Serial.println(buf);
#endif
}

static float round1(float v) { return roundf(v * 10.0f) / 10.0f; }

static bool normalizeUid(const char* in, char* out, size_t outSize) {
  char hex[32];
  int n = 0;
  for (const char* p = in; *p; p++) {
    char c = *p;
    if (c >= 'a' && c <= 'f') c -= 32;
    if ((c >= '0' && c <= '9') || (c >= 'A' && c <= 'F')) {
      if (n >= 30) return false;
      hex[n++] = c;
    }
  }
  if (n == 0 || (n % 2) != 0) return false;
  size_t o = 0;
  for (int i = 0; i < n; i += 2) {
    if (o + 3 >= outSize) return false;
    if (i > 0) out[o++] = ' ';
    out[o++] = hex[i];
    out[o++] = hex[i + 1];
  }
  out[o] = 0;
  return true;
}

static int findTag(const char* uid) {
  for (int i = 0; i < tagCount; i++)
    if (strcmp(tags[i].uid, uid) == 0) return i;
  return -1;
}

static void loadDemoTags() {
  tagCount = 0;
  for (size_t i = 0; i < sizeof(DEMO) / sizeof(DEMO[0]) && tagCount < MAX_TAGS; i++) {
    tags[tagCount++] = DEMO[i];
  }
}

// ======================= Salida JSON (activa cuando STANDALONE_LOCAL_MODE == 0) =======================
static void sendDoc(JsonDocument& doc, bool telemetry) {
#if STANDALONE_LOCAL_MODE
  (void)doc;
  (void)telemetry;
  return;
#else
  static char out[520];
  size_t n = serializeJson(doc, out, sizeof(out) - 1);
  if (n == 0 || n >= sizeof(out) - 1) return;
  Serial.println(out);
#if USE_WIFI
  bool pushWifi = !telemetry;
  if (telemetry) {
    unsigned long now = millis();
    if (tWifiTele == 0 || now - tWifiTele >= WIFI_TELEMETRY_MS) {
      tWifiTele = now;
      pushWifi = true;
    }
  }
  if (pushWifi && txQueue) {
    Msg m;
    memcpy(m.b, out, n + 1);
    if (xQueueSend(txQueue, &m, 0) != pdTRUE && !telemetry) {
      Msg drop;
      xQueueReceive(txQueue, &drop, 0);
      xQueueSend(txQueue, &m, 0);
    }
  }
#endif
#endif
}

static JsonObject beginEvent(JsonDocument& doc, const char* name) {
  doc["type"] = "event";
  doc["deviceId"] = DEVICE_ID;
  doc["ts"] = millis();
  doc["event"] = name;
  return doc["data"].to<JsonObject>();
}

static void emitSimple(const char* name) {
  JsonDocument doc;
  beginEvent(doc, name);
  sendDoc(doc, false);
}

static void emitError(const char* msg) {
  JsonDocument doc;
  JsonObject d = beginEvent(doc, "ERROR");
  d["message"] = msg;
  sendDoc(doc, false);
}

static void emitIrTriggered(int room, const char* tag) {
  JsonDocument doc;
  JsonObject d = beginEvent(doc, "IR_TRIGGERED");
  d["room"] = room;
  if (tag && tag[0]) d["tag"] = tag; else d["tag"] = nullptr;
  d["detected"] = true;
  sendDoc(doc, false);
}

static void emitPackageDetected() {
  JsonDocument doc;
  JsonObject d = beginEvent(doc, "PACKAGE_DETECTED");
  d["distanceCm"] = round1(distanceCm);
  sendDoc(doc, false);
}

static void emitReviewCountdown() {
  JsonDocument doc;
  JsonObject d = beginEvent(doc, "REVIEW_COUNTDOWN");
  if (curTag[0]) d["tag"] = curTag; else d["tag"] = nullptr;
  d["ms"] = (unsigned long)REVIEW_COUNTDOWN_MS;
  if (decReason) d["reason"] = decReason;
  sendDoc(doc, false);
}

static void sendTelemetry() {
#if STANDALONE_LOCAL_MODE
  return;
#else
  JsonDocument doc;
  doc["type"] = "telemetry";
  doc["deviceId"] = DEVICE_ID;
  doc["ts"] = millis();
  doc["state"] = STATE_NAMES[state];
  doc["distanceCm"] = round1(distanceCm);
  doc["tempC"] = round1(tempC);
  doc["humidity"] = round1(humidity);
  JsonArray ir = doc["ir"].to<JsonArray>();
  ir.add(irRoom[0]);
  ir.add(irRoom[1]);
  doc["motion"] = false;
  long remaining = 0;
  if (state == ST_REVIEW_COUNTDOWN) {
    long el = (long)(millis() - countdownStart);
    remaining = (long)REVIEW_COUNTDOWN_MS - el;
    if (remaining < 0) remaining = 0;
  }
  doc["countdownMs"] = remaining;
  if (hasTag) doc["tag"] = curTag; else doc["tag"] = nullptr;
  JsonArray sv = doc["servos"].to<JsonArray>();
  for (int i = 0; i < 3; i++) sv.add(servoAngle[i]);
  doc["buzzer"] = buzzerOn;
  doc["paused"] = paused;
  doc["wifi"] = (bool)wifiUp;
  sendDoc(doc, true);
#endif
}

// ======================= Actuadores (100% NO BLOQUEANTES) =======================
// Enciende el PWM del servo y ordena el ángulo AL INSTANTE (0 ms de delay),
// para que el ultrasónico HC-SR04 empiece a medir desde el primer milisegundo
// en que el Servo 1 empieza a empujar la caja.
// Pasados SERVO_PWM_HOLD_MS (320 ms), updateServosDetach() suelta el PWM en segundo plano.
static void startServoMoveNonBlocking(int idx, int angle) {
  if (!servos[idx].attached()) {
    servos[idx].setPeriodHertz(50);
    servos[idx].attach(SERVO_PINS[idx], 500, 2400);
  }
  servos[idx].write(angle);
  servoAngle[idx] = angle;
  unsigned long now = millis();
  servoDetachAt[idx] = now + SERVO_PWM_HOLD_MS;
  lastServoMoveAt = now;
  irActiveSince[0] = 0;
  irActiveSince[1] = 0;
}

static void updateServosDetach() {
  unsigned long now = millis();
  for (int i = 0; i < 3; i++) {
    if (servoDetachAt[i] != 0 && (long)(now - servoDetachAt[i]) >= 0) {
      servoDetachAt[i] = 0;
      if (servos[i].attached()) {
        servos[i].detach();
      }
      pinMode(SERVO_PINS[i], OUTPUT);
      digitalWrite(SERVO_PINS[i], LOW);
    }
  }
}

static void moveServo(int idx, int angle, int room) {
  startServoMoveNonBlocking(idx, angle);
  localBanner("  [SERVO %d - GPIO %d] -> %d grados (%s)",
              idx + 1,
              SERVO_PINS[idx],
              angle,
              angle == OPEN_ANG[idx] ? "ABIERTO" : "REPOSO");
  if (paused) return;
  JsonDocument doc;
  JsonObject d = beginEvent(doc, "SERVO_MOVED");
  d["servo"] = idx + 1;
  d["angle"] = angle;
  if (room > 0) d["room"] = room;
  sendDoc(doc, false);
  tTele = millis();
  sendTelemetry();
}

static void servosToRestSilent() {
  for (int i = 0; i < 3; i++) {
    startServoMoveNonBlocking(i, REST_ANG[i]);
    delay(250);
    servos[i].detach();
    servoDetachAt[i] = 0;
    pinMode(SERVO_PINS[i], OUTPUT);
    digitalWrite(SERVO_PINS[i], LOW);
  }
}

static void physBuzzer(bool on) {
  buzzerPhys = on;
  digitalWrite(PIN_BUZZER, (on == (BUZZER_ACTIVE_HIGH != 0)) ? HIGH : LOW);
}

// Pitido corto de confirmación (no bloqueante) cuando el RFID detecta un medicamento
static void beepBuzzer(unsigned long durationMs) {
  if (buzzerOn) return;  // No interrumpir si ya está sonando la alarma de revisión
  physBuzzer(true);
  buzzerBeepUntil = millis() + durationMs;
}

static void setBuzzer(bool on, const char* reason) {
  if (!on) {
    buzzerBeepUntil = 0;
    physBuzzer(false);
  }
  if (buzzerOn == on) return;
  buzzerOn = on;
  buzzerToggle = millis();
  if (on) buzzerBeepUntil = 0;
  physBuzzer(on);
  if (!paused) {
    JsonDocument doc;
    JsonObject d = beginEvent(doc, "BUZZER");
    d["on"] = on;
    if (reason) d["reason"] = reason; else d["reason"] = nullptr;
    sendDoc(doc, false);
  }
}

static void updateBuzzer() {
  unsigned long now = millis();
  if (buzzerOn) {
    if (now - buzzerToggle >= BUZZER_BEEP_MS) {
      buzzerToggle = now;
      physBuzzer(!buzzerPhys);
    }
    return;
  }
  if (buzzerBeepUntil != 0 && (long)(now - buzzerBeepUntil) >= 0) {
    buzzerBeepUntil = 0;
    physBuzzer(false);
  }
}

// ======================= Sensores (igual a firmware/tests/*) =======================
// 1. Ultrasónico HC-SR04 (test_ultrasonico_hcsr04.ino: TRIG=33, ECHO=32, < 8.0 cm)
static void sampleDistance() {
  // En ST_WAIT_IR pausamos el ultrasónico para respuesta instantánea del IR.
  if (state == ST_WAIT_IR) return;
  unsigned long intervalMs = (state == ST_WAIT_ULTRASONIC) ? DIST_SAMPLE_MS : DIST_IDLE_SAMPLE_MS;
  if (millis() - tDist < intervalMs) return;
  tDist = millis();

  digitalWrite(PIN_TRIG, LOW);
  delayMicroseconds(3);
  digitalWrite(PIN_TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(PIN_TRIG, LOW);

  unsigned long durationUs = pulseIn(PIN_ECHO, HIGH, ECHO_TIMEOUT_US);
  if (durationUs == 0) {
    distanceCm = 400.0f;
    if (state == ST_WAIT_ULTRASONIC) usHits = 0;
    return;
  }
  distanceCm = (durationUs * 0.0343f) / 2.0f;
  if (state == ST_WAIT_ULTRASONIC) {
    if (distanceCm < DETECT_CM) {
      if (usHits < 100) usHits++;
    } else {
      usHits = 0;
    }
  } else {
    usHits = 0;
  }
}

// 2. DHT11 (test_dht11.ino: GPIO 4, dht.readHumidity() y dht.readTemperature())
static bool readDhtNow() {
  float h = dht.readHumidity();
  float t = dht.readTemperature();
  if (isnan(h) || isnan(t)) {
    dhtOk = false;
    return false;
  }
  dhtOk = true;
  tempC = t;
  humidity = h;
  return true;
}

static void sampleDhtBackground() {
  // En ST_IDLE actualizamos temperatura y humedad cada 3 s para que la telemetría esté viva.
  // Durante el viaje por la banda (ST_PRE_SERVO1, ST_WAIT_ULTRASONIC, ST_WAIT_IR) no leemos
  // DHT11 para no restar ni un milisegundo al HC-SR04 ni a los sensores IR.
  if (state != ST_IDLE) return;
  if (millis() - tDht < DHT_SAMPLE_MS) return;
  tDht = millis();
  readDhtNow();
}

// 3. Infrarrojos Cajas Habitación 1 y 2 (test_ir_hab1/2.ino: GPIO 34 y 35, activo en LOW)
//    Muestreo continuo en cada vuelta del loop (>5000 Hz en ST_WAIT_IR) con filtro de
//    duración mínima (IR_CONFIRM_MS = 25 ms) + ventana de inmunidad al mover servos (180 ms)
//    para ignorar picos EMI sin perder nunca el paso rápido del medicamento.
static void sampleBoxSensors() {
  static bool prevIr[2] = {false, false};
  unsigned long now = millis();
  int rawIr[2] = {digitalRead(PIN_IR_ROOM1), digitalRead(PIN_IR_ROOM2)};
  bool servoBlanking = (lastServoMoveAt != 0) && (now - lastServoMoveAt < IR_SERVO_BLANK_MS);

  for (int i = 0; i < 2; i++) {
    bool level = (IR_ACTIVE_LOW != 0) ? (rawIr[i] == LOW) : (rawIr[i] == HIGH);
    if (servoBlanking || !level) {
      irActiveSince[i] = 0;
    } else {
      if (irActiveSince[i] == 0) {
        irActiveSince[i] = now;
      } else if (now - irActiveSince[i] >= IR_CONFIRM_MS) {
        if (state == ST_WAIT_IR && decRoom == (i + 1)) {
          irConfirmed[i] = true;
        }
      }
    }

    if (state == ST_WAIT_IR) {
      irRoom[i] = irConfirmed[i] || (!servoBlanking && level && irActiveSince[i] != 0 && (now - irActiveSince[i] >= IR_CONFIRM_MS));
    } else {
      irConfirmed[i] = false;
      irRoom[i] = (!servoBlanking && level && irActiveSince[i] != 0 && (now - irActiveSince[i] >= IR_CONFIRM_MS));
    }
  }

  if (irRoom[0] != prevIr[0] || irRoom[1] != prevIr[1]) {
    prevIr[0] = irRoom[0];
    prevIr[1] = irRoom[1];
    tTele = now;
    sendTelemetry();
  }
}

// 4. Lector RFID RC522 (test_rfid_rc522.ino: SS=5, SCK=18, MOSI=23, MISO=19, RST=22)
//    Reinicializacion robusta por hardware (pin RST) para recuperar el RC522 si el ruido
//    electromagnetico (EMI) de los servos o el motor DC bloquea sus registros internos.
static void reinitRfid() {
  pinMode(PIN_RFID_RST, OUTPUT);
  digitalWrite(PIN_RFID_RST, LOW);
  delay(2);
  digitalWrite(PIN_RFID_RST, HIGH);
  delay(15);
  rfid.PCD_Init();
  rfid.PCD_SetAntennaGain(rfid.RxGain_max);
  byte v = rfid.PCD_ReadRegister(MFRC522::VersionReg);
  rfidPresent = !(v == 0x00 || v == 0xFF);
  tRfidRefresh = millis();
}

static void ensureRfidReady() {
  unsigned long now = millis();
  byte v = rfid.PCD_ReadRegister(MFRC522::VersionReg);
  byte txCtrl = rfid.PCD_ReadRegister(MFRC522::TxControlReg);
  byte errReg = rfid.PCD_ReadRegister(MFRC522::ErrorReg);
  bool periodicRefresh = (now - tRfidRefresh >= RFID_REFRESH_MS);
  if (v == 0x00 || v == 0xFF || (txCtrl & 0x03) != 0x03 || (errReg & 0x1B) != 0 || periodicRefresh) {
    reinitRfid();
  } else {
    rfidPresent = true;
  }
}

static bool readRfid(char* out, size_t outSize) {
  ensureRfidReady();
  if (!rfidPresent) return false;
  // Igual que MFRC522::PICC_IsNewCardPresent(): restaurar registros de modulacion/baudrate
  // antes de cada consulta para evitar que quede trabado tras interferencias.
  rfid.PCD_WriteRegister(MFRC522::TxModeReg, 0x00);
  rfid.PCD_WriteRegister(MFRC522::RxModeReg, 0x00);
  rfid.PCD_WriteRegister(MFRC522::ModWidthReg, 0x26);

  // Despertar tanto tarjetas nuevas (IDLE -> REQA) como tarjetas que quedaron en HALT (WUPA)
  byte atqa[2];
  byte atqaSize = sizeof(atqa);
  MFRC522::StatusCode status = rfid.PICC_RequestA(atqa, &atqaSize);
  if (status != MFRC522::STATUS_OK && status != MFRC522::STATUS_COLLISION) {
    atqaSize = sizeof(atqa);
    status = rfid.PICC_WakeupA(atqa, &atqaSize);
  }
  if (status != MFRC522::STATUS_OK && status != MFRC522::STATUS_COLLISION) return false;
  if (!rfid.PICC_ReadCardSerial()) return false;
  char* p = out;
  size_t left = outSize;
  for (byte i = 0; i < rfid.uid.size; i++) {
    int w = snprintf(p, left, i ? " %02X" : "%02X", rfid.uid.uidByte[i]);
    if (w < 0 || (size_t)w >= left) break;
    p += w;
    left -= w;
  }
  rfid.PICC_HaltA();
  rfid.PCD_StopCrypto1();
  tRfidRefresh = millis();
  return true;
}

// ======================= Cambios de Estado y Decisión =======================
static void setState(State s) {
  if (s == state) return;
  State from = state;
  state = s;
  stateStart = millis();
  lastPrintedSec = -1;

  JsonDocument doc;
  JsonObject d = beginEvent(doc, "STATE_CHANGED");
  d["from"] = STATE_NAMES[from];
  d["to"] = STATE_NAMES[s];
  sendDoc(doc, false);
}

static void resetPackage() {
  hasTag = false;
  curTag[0] = 0;
  curName[0] = 0;
  curIdx = -1;
  decOk = false;
  decReason = nullptr;
  decRoom = 0;
  servo1Pushed = false;
  servo1Returned = false;
  servo1PushAt = 0;
  gateOpened = false;
  irSeen = false;
  irSeenAt = 0;
  irActiveSince[0] = 0;
  irActiveSince[1] = 0;
  irConfirmed[0] = false;
  irConfirmed[1] = false;
  irRoom[0] = false;
  irRoom[1] = false;
  countdownStart = 0;
  buzzerStart = 0;
  usHits = 0;
}

static void finishCycle() {
  localBanner("==============================================================");
  localBanner("[FIN DE CICLO] Todos los servos en reposo (S1=120, S2=50, S3=50).");
  localBanner("Listo: acerca el siguiente medicamento al lector RFID RC522...");
  localBanner("==============================================================\n");
  servosToRestSilent();
  setBuzzer(false, "end");
  reinitRfid();
  resetPackage();
  cycleEndedAt = millis();
  setState(ST_IDLE);
}

static void abortCycleSilently() {
  setBuzzer(false, "reset");
  servosToRestSilent();
  reinitRfid();
  resetPackage();
  cycleEndedAt = millis();
  state = ST_IDLE;
  stateStart = millis();
}

static void evaluateDecision() {
  decOk = false;
  decReason = nullptr;
  decRoom = 0;

  // 1. Si el usuario forzó un destino por Monitor Serial ('1', '2', 'r')
  if (localTestOverride == 1) {
    decOk = true;
    decRoom = 1;
    strncpy(curName, "Prueba Hab 1 (Servo 2)", sizeof(curName) - 1);
    return;
  } else if (localTestOverride == 2) {
    decOk = true;
    decRoom = 2;
    strncpy(curName, "Prueba Hab 2 (Servo 3)", sizeof(curName) - 1);
    return;
  } else if (localTestOverride == 3) {
    decOk = false;
    decRoom = 0;
    decReason = "FORZADO_REVISION";
    strncpy(curName, "Prueba Revision (Buzzer)", sizeof(curName) - 1);
    return;
  }

  // 2. Si el UID está en la tabla DEMO_TAGS (o enviado por SET_TAG)
  if (curIdx >= 0) {
    const TagInfo& t = tags[curIdx];
    strncpy(curName, t.name, sizeof(curName) - 1);
    decRoom = t.room;
#if REQUIRE_ACTIVE_REQUEST
    bool isExpected = (expectedTag[0] != 0 && strcmp(expectedTag, curTag) == 0);
    if (!t.requested && !isExpected) {
      decOk = false;
      decReason = "NOT_REQUESTED";
      return;
    }
#endif
    if (!dhtOk) {
      // Si el DHT11 falló o está desconectado, en prueba local no bloqueamos o informamos
      decOk = true;
      return;
    }
    if (fabsf(curTemp - t.temp) <= t.tempTol) {
      decOk = true;
    } else {
      decOk = false;
      decReason = "TEMP_OUT_OF_RANGE";
    }
    return;
  }

  // 3. Si en prueba local pasas un llavero/tarjeta cuyo UID no estaba en DEMO_TAGS:
  //    En modo local rotamos automáticamente Habitación 1 -> Habitación 2 -> Revisión
  //    (y validamos temperatura si el DHT11 leyó fuera de rango).
#if STANDALONE_LOCAL_MODE
  int slot = unknownTagCycle % 3;
  unknownTagCycle++;
  if (dhtOk && fabsf(curTemp - DEFAULT_TARGET_TEMP_C) > DEFAULT_TEMP_TOL_C) {
    decOk = false;
    decRoom = 0;
    decReason = "TEMP_OUT_OF_RANGE";
    snprintf(curName, sizeof(curName), "Tag %s (Temp fuera rango)", curTag);
  } else if (slot == 0) {
    decOk = true;
    decRoom = 1;
    snprintf(curName, sizeof(curName), "Medicamento Hab 1 (%s)", curTag);
  } else if (slot == 1) {
    decOk = true;
    decRoom = 2;
    snprintf(curName, sizeof(curName), "Medicamento Hab 2 (%s)", curTag);
  } else {
    decOk = false;
    decRoom = 0;
    decReason = "REVISION_PROGRAMADA";
    snprintf(curName, sizeof(curName), "Medicamento a Revision (%s)", curTag);
  }
#else
  decOk = false;
  decRoom = 0;
  decReason = "UNKNOWN_TAG";
  strncpy(curName, "Tag desconocido", sizeof(curName) - 1);
#endif
}

// Regresa Servo 1 a 120° (reposo) después de haber empujado el medicamento
static void checkServo1Return(unsigned long now) {
  if (servo1Pushed && !servo1Returned && (now - servo1PushAt >= SERVO1_PUSH_HOLD_MS)) {
    servo1Returned = true;
    moveServo(0, REST_ANG[0], 0);
  }
}

// ======================= Máquina de Estados Principal =======================
static void runFsm() {
  unsigned long now = millis();
  if (paused) return;

  switch (state) {
    // ------------------------------------------------------------------------
    // PASO 1: Esperando lectura de tarjeta RFID
    // ------------------------------------------------------------------------
    case ST_IDLE: {
      if (now - cycleEndedAt < RFID_COOLDOWN_MS) break;
      if (now - tRfid < RFID_POLL_MS) break;
      tRfid = now;

      char raw[40];
      if (!readRfid(raw, sizeof(raw))) break;
      char uid[24];
      if (!normalizeUid(raw, uid, sizeof(uid))) break;

      resetPackage();
      strcpy(curTag, uid);
      hasTag = true;
      curIdx = findTag(uid);

      // Pitido corto de confirmación al detectar el medicamento por RFID
      beepBuzzer(RFID_BEEP_MS);

      JsonDocument doc;
      JsonObject d = beginEvent(doc, "RFID_READ");
      d["tag"] = curTag;
      d["known"] = curIdx >= 0;
      sendDoc(doc, false);

      localBanner("\n==============================================================");
      localBanner("[PASO 1 - RFID] Medicamento detectado! UID: \"%s\"", curTag);
      localBanner("[PASO 2 - TEMPERATURA] Iniciando cuenta regresiva de %lu s para medir DHT11...",
                  TEMP_MEASURE_COUNTDOWN_MS / 1000UL);
      setState(ST_TEMP_COUNTDOWN);
      break;
    }

    // ------------------------------------------------------------------------
    // PASO 2: Cuenta regresiva para medir temperatura (DHT11) y tomar decisión
    // ------------------------------------------------------------------------
    case ST_TEMP_COUNTDOWN: {
      unsigned long elapsed = now - stateStart;
      if (elapsed < TEMP_MEASURE_COUNTDOWN_MS) {
        int secLeft = (int)((TEMP_MEASURE_COUNTDOWN_MS - elapsed + 999UL) / 1000UL);
        if (secLeft != lastPrintedSec) {
          lastPrintedSec = secLeft;
          localBanner("  -> Midiendo temperatura en %d s...", secLeft);
        }
        break;
      }

      // Al terminar la cuenta regresiva, leemos el DHT11 (GPIO 4)
      tDht = now;
      bool readOk = readDhtNow();
      curTemp = tempC;
      curHum = humidity;

      if (readOk) {
        localBanner("  [DHT11 - GPIO 4] Lectura OK -> Temperatura: %.1f C | Humedad: %.0f %%",
                    curTemp, curHum);
      } else {
        localBanner("  [DHT11 - GPIO 4] AVISO: Sin respuesta del DHT11 (usando %.1f C de referencia)",
                    curTemp);
      }

      {
        JsonDocument doc;
        JsonObject d = beginEvent(doc, "TEMP_MEASURED");
        d["tag"] = curTag;
        d["tempC"] = round1(curTemp);
        d["humidity"] = round1(curHum);
        sendDoc(doc, false);
      }

      // Establecer la decisión
      evaluateDecision();

      {
        JsonDocument doc;
        JsonObject d = beginEvent(doc, "INSPECTION_RESULT");
        d["tag"] = curTag;
        d["tempC"] = round1(curTemp);
        d["humidity"] = round1(curHum);
        d["status"] = decOk ? "DELIVERED" : "REVIEW";
        if (decReason) d["reason"] = decReason; else d["reason"] = nullptr;
        if (decRoom > 0) d["room"] = decRoom; else d["room"] = nullptr;
        sendDoc(doc, false);
      }

      if (decOk) {
        localBanner("[DECISION] >>> APROBADO (%s) -> Destino: HABITACION %d (se accionara SERVO %d cuando lo detecte el ultrasonico) <<<",
                    curName, decRoom, decRoom == 1 ? 2 : 3);
      } else {
        localBanner("[DECISION] >>> RECHAZADO / REVISION (%s | Motivo: %s) -> Ningun servo de compuerta se abrira; caera a Caja de Revision <<<",
                    curName, decReason ? decReason : "REVISION");
      }

      localBanner("[PASO 3 - MARGEN SERVO 1] Esperando %lu segundos antes de accionar Servo 1...",
                  PRE_SERVO1_DELAY_MS / 1000UL);
      setState(ST_PRE_SERVO1);
      break;
    }

    // ------------------------------------------------------------------------
    // PASO 3: Margen de 2 segundos después de la decisión para accionar Servo 1
    // ------------------------------------------------------------------------
    case ST_PRE_SERVO1: {
      unsigned long elapsed = now - stateStart;
      if (elapsed < PRE_SERVO1_DELAY_MS) {
        int secLeft = (int)((PRE_SERVO1_DELAY_MS - elapsed + 999UL) / 1000UL);
        if (secLeft != lastPrintedSec) {
          lastPrintedSec = secLeft;
          localBanner("  -> Accionando Servo 1 en %d s...", secLeft);
        }
        break;
      }

      // Accionar Servo 1 (GPIO 25: 120° -> 0° abierto) para empujar el medicamento a la banda
      localBanner("[ACCION SERVO 1] Empujando medicamento a la banda (Servo 1: 120 -> 0 grados)...");
      moveServo(0, OPEN_ANG[0], 0);
      servo1Pushed = true;
      servo1Returned = false;
      servo1PushAt = now;
      usHits = 0;

      localBanner("[PASO 4 - ESPERANDO ULTRASONICO] Esperando hasta que el HC-SR04 (TRIG=33, ECHO=32) detecte el paquete (< %.1f cm)...",
                  DETECT_CM);
      setState(ST_WAIT_ULTRASONIC);
      break;
    }

    // ------------------------------------------------------------------------
    // PASO 4: Esperando hasta que el ultrasónico detecte el paquete (< 8.0 cm)
    // ------------------------------------------------------------------------
    case ST_WAIT_ULTRASONIC: {
      checkServo1Return(now);

      // Se espera hasta que el ultrasónico detecte el paquete (o timeout de seguridad de 20s para no quedar bloqueado si la caja no pasó)
      if (usHits < DETECT_CONFIRM) {
        if (now - stateStart >= 20000UL) {
          localBanner("  [TIMEOUT ULTRASONICO] No se detecto paquete en 20s -> Reiniciando a espera de RFID.");
          finishCycle();
        }
        break;
      }

      emitPackageDetected();
      localBanner("  [HC-SR04 DETECTADO] Paquete detectado a %.1f cm (< %.1f cm)!",
                  distanceCm, DETECT_CM);

      if (decOk) {
        // APROBADO: Indicar si se acciona Servo 2 (Hab 1) o Servo 3 (Hab 2) y abrirlo
        int gateServoIdx = (decRoom == 2) ? 2 : 1; // 1 = Servo 2 (GPIO 26), 2 = Servo 3 (GPIO 27)
        localBanner("[PASO 5 - COMPUERTA HABITACION %d] Ultrasonico detecto el paquete -> Accionando SERVO %d (GPIO %d: 45 -> 0 grados)!",
                    decRoom, gateServoIdx + 1, SERVO_PINS[gateServoIdx]);
        moveServo(gateServoIdx, OPEN_ANG[gateServoIdx], decRoom);
        gateOpened = true;
        irSeen = false;
        // Limpiar cualquier estado previo del filtro IR antes de esperar la caída real
        irActiveSince[0] = 0;
        irActiveSince[1] = 0;
        irConfirmed[0] = false;
        irConfirmed[1] = false;
        irRoom[0] = false;
        irRoom[1] = false;

        int irPin = (decRoom == 2) ? PIN_IR_ROOM2 : PIN_IR_ROOM1;
        localBanner("[PASO 6 - ESPERANDO INFRARROJO] Esperando hasta que el sensor IR de Habitacion %d (GPIO %d) se active...",
                    decRoom, irPin);
        setState(ST_WAIT_IR);
      } else {
        // RECHAZADO (CAJA DE REVISIÓN): Ningún servo se acciona (Servo 2 y 3 quedan en 45°)
        // e inicia cuenta regresiva de 4 segundos para accionar el Buzzer.
        localBanner("[PASO 5 - CAJA DE REVISION] Ultrasonico detecto el paquete -> NO se acciona Servo 2 ni Servo 3 (caida a caja de revision).");
        localBanner("[CUENTA REGRESIVA REVISION] Iniciando espera de %lu segundos para accionar el Buzzer...",
                    REVIEW_COUNTDOWN_MS / 1000UL);
        countdownStart = now;
        emitReviewCountdown();
        setState(ST_REVIEW_COUNTDOWN);
      }
      break;
    }

    // ------------------------------------------------------------------------
    // PASO 5A: Se accionó Servo 2 o Servo 3 -> esperar hasta que el IR se active
    // ------------------------------------------------------------------------
    case ST_WAIT_IR: {
      checkServo1Return(now);
      int roomIdx = (decRoom == 2) ? 1 : 0;
      int gateServoIdx = (decRoom == 2) ? 2 : 1;

      if (!irSeen && irConfirmed[roomIdx]) {
        irSeen = true;
        irSeenAt = now;
        irRoom[roomIdx] = true;
        emitIrTriggered(decRoom, curTag);
        localBanner("  [IR HABITACION %d - GPIO %d] >>> SEÑAL INFRARROJA ACTIVADA! Medicamento recibido en Caja Habitacion %d <<<",
                    decRoom,
                    decRoom == 2 ? PIN_IR_ROOM2 : PIN_IR_ROOM1,
                    decRoom);
      }

      // Si tras IR_WAIT_TIMEOUT_MS (30 s) la caja se atascó en la rampa y no activó el IR, cerrar compuerta y liberar el lector RFID
      if (!irSeen && (now - stateStart >= IR_WAIT_TIMEOUT_MS)) {
        localBanner("  [TIMEOUT IR] No se detecto paso por IR en %lu s -> Cerrando compuerta y liberando RFID.",
                    IR_WAIT_TIMEOUT_MS / 1000UL);
        moveServo(gateServoIdx, REST_ANG[gateServoIdx], decRoom);
        if (!servo1Returned) moveServo(0, REST_ANG[0], 0);
        finishCycle();
        break;
      }

      // Cuando se activa el IR, damos un breve margen (600 ms) para que termine de caer y cerramos el servo a 45°
      if (irSeen && (now - irSeenAt >= IR_CLOSE_DELAY_MS)) {
        localBanner("  [CERRANDO COMPUERTA] Regresando SERVO %d a posicion de reposo (%d grados)...",
                    gateServoIdx + 1, REST_ANG[gateServoIdx]);
        moveServo(gateServoIdx, REST_ANG[gateServoIdx], decRoom);
        if (!servo1Returned) moveServo(0, REST_ANG[0], 0);
        finishCycle();
      }
      break;
    }

    // ------------------------------------------------------------------------
    // PASO 5B: Caja de Revisión -> cuenta regresiva de 4 s tras el ultrasónico
    // ------------------------------------------------------------------------
    case ST_REVIEW_COUNTDOWN: {
      checkServo1Return(now);
      unsigned long elapsed = now - countdownStart;
      if (elapsed < REVIEW_COUNTDOWN_MS) {
        int secLeft = (int)((REVIEW_COUNTDOWN_MS - elapsed + 999UL) / 1000UL);
        if (secLeft != lastPrintedSec) {
          lastPrintedSec = secLeft;
          localBanner("  -> Caja de Revision: Buzzer se accionara en %d s...", secLeft);
        }
        break;
      }

      // Terminaron los 4 segundos -> accionar el Buzzer (GPIO 16)
      localBanner("[PASO 6 - ALARMA BUZZER] Cuenta regresiva de 4 s terminada -> ACCIONANDO BUZZER (GPIO 16) por %lu segundos!",
                  ALARM_MS / 1000UL);
      buzzerStart = now;
      setBuzzer(true, decReason ? decReason : "REVIEW");
      setState(ST_ALARM_BUZZER);
      break;
    }

    // ------------------------------------------------------------------------
    // PASO 5C: Buzzer activo durante 3 segundos y fin de ciclo
    // ------------------------------------------------------------------------
    case ST_ALARM_BUZZER: {
      checkServo1Return(now);
      if (now - buzzerStart >= ALARM_MS) {
        localBanner("  [BUZZER - GPIO 16] Alarma finalizada.");
        setBuzzer(false, "end");
        if (!servo1Returned) moveServo(0, REST_ANG[0], 0);
        finishCycle();
      }
      break;
    }
  }
}

// ======================= Comandos por Monitor Serial =======================
static void printLiveSensors() {
  byte v = rfid.PCD_ReadRegister(MFRC522::VersionReg);
  byte tx = rfid.PCD_ReadRegister(MFRC522::TxControlReg);
  localBanner("\n--- ESTADO ACTUAL DE SENSORES Y SERVOS ---");
  localBanner("  Estado FSM   : %s", STATE_LABELS_LOCAL[state]);
  localBanner("  RFID RC522   : VersionReg=0x%02X | TxControlReg=0x%02X (%s)",
              v, tx, (v != 0x00 && v != 0xFF && (tx & 0x03) == 0x03) ? "ANTENA ACTIVA OK" : "REINICIANDO ANTENA...");
  localBanner("  Modo prueba  : %s",
              localTestOverride == 1 ? "FORZADO HABITACION 1 (Servo 2)" :
              localTestOverride == 2 ? "FORZADO HABITACION 2 (Servo 3)" :
              localTestOverride == 3 ? "FORZADO REVISION (4s -> Buzzer)" :
                                       "AUTOMATICO (segun UID / rotacion)");
  localBanner("  DHT11 (G4)   : %s | Temp = %.1f C | Humedad = %.0f %%",
              dhtOk ? "OK" : "SIN RESPUESTA", tempC, humidity);
  localBanner("  HC-SR04      : %.1f cm (umbral < %.1f cm | TRIG=33, ECHO=32)", distanceCm, DETECT_CM);
  localBanner("  IR Hab 1(G34): %s | IR Hab 2(G35): %s",
              irRoom[0] ? "DETECTADO (LOW)" : "LIBRE (HIGH)",
              irRoom[1] ? "DETECTADO (LOW)" : "LIBRE (HIGH)");
  localBanner("  Servos       : S1(G25)=%d° | S2(G26)=%d° | S3(G27)=%d°",
              servoAngle[0], servoAngle[1], servoAngle[2]);
  localBanner("------------------------------------------\n");
}

static void setPaused(bool p) {
  if (p == paused) return;
  if (p) abortCycleSilently();
  paused = p;
  JsonDocument doc;
  JsonObject d = beginEvent(doc, "PAUSED");
  d["paused"] = paused;
  sendDoc(doc, false);
}

static void handleJsonCommand(const char* line) {
  JsonDocument doc;
  if (deserializeJson(doc, line)) return;
  const char* cmd = doc["cmd"] | "";
  if (!*cmd) return;

  if (!strcmp(cmd, "SET_TAG")) {
    char uid[24];
    if (!normalizeUid(doc["tag"] | "", uid, sizeof(uid))) { emitError("SET_TAG: tag invalido"); return; }
    int i = findTag(uid);
    if (i < 0) {
      if (tagCount >= MAX_TAGS) { emitError("SET_TAG: tabla llena"); return; }
      i = tagCount++;
    }
    TagInfo& t = tags[i];
    strcpy(t.uid, uid);
    strncpy(t.name, doc["name"] | "", sizeof(t.name) - 1);
    t.name[sizeof(t.name) - 1] = 0;
    t.temp = doc["targetTempC"] | DEFAULT_TARGET_TEMP_C;
    t.tempTol = doc["tempToleranceC"] | DEFAULT_TEMP_TOL_C;
    t.room = doc["room"] | 1;
    if (t.room != 1 && t.room != 2) t.room = 1;
    t.requested = doc["requested"] | true;
  } else if (!strcmp(cmd, "CLEAR_TAGS")) {
    tagCount = 0;
  } else if (!strcmp(cmd, "PAUSE")) {
    setPaused(true);
  } else if (!strcmp(cmd, "RESUME")) {
    setPaused(false);
  } else if (!strcmp(cmd, "PING")) {
    emitSimple("PONG");
  } else if (!strcmp(cmd, "EXPECT")) {
    char uid[24];
    if (normalizeUid(doc["tag"] | "", uid, sizeof(uid))) {
      strcpy(expectedTag, uid);
      int idx = findTag(uid);
      if (idx >= 0) tags[idx].requested = true;
    } else expectedTag[0] = 0;
  }
}

static void handleLocalShortcut(const char* line) {
  char c = line[0];
  if (c == '1') {
    localTestOverride = 1;
    localBanner(">>> [MODO PRUEBA] Proximo medicamento RFID ira a HABITACION 1 (accionara SERVO 2 en GPIO 26) <<<");
  } else if (c == '2') {
    localTestOverride = 2;
    localBanner(">>> [MODO PRUEBA] Proximo medicamento RFID ira a HABITACION 2 (accionara SERVO 3 en GPIO 27) <<<");
  } else if (c == 'r' || c == 'R') {
    localTestOverride = 3;
    localBanner(">>> [MODO PRUEBA] Proximo medicamento RFID sera RECHAZADO -> CAJA DE REVISION (4 s tras ultrasonico -> Buzzer) <<<");
  } else if (c == 'a' || c == 'A') {
    localTestOverride = 0;
    localBanner(">>> [MODO PRUEBA] Modo AUTOMATICO activado (segun UID/temperatura o rotacion Hab 1 -> Hab 2 -> Revision) <<<");
  } else if (c == 's' || c == 'S') {
    sampleDistance();
    readDhtNow();
    sampleBoxSensors();
    printLiveSensors();
  } else if (c == 'x' || c == 'X') {
    abortCycleSilently();
    localBanner(">>> [REINICIO] Ciclo cancelado. Servos en reposo (S1=120, S2=45, S3=45). Esperando RFID... <<<");
  }
}

static void pollSerial() {
  static char buf[520];
  static size_t n = 0;
  while (Serial.available()) {
    char c = (char)Serial.read();
    if (c == '\n' || c == '\r') {
      if (n > 0) {
        buf[n] = 0;
        if (buf[0] == '{') handleJsonCommand(buf);
        else handleLocalShortcut(buf);
        n = 0;
      }
    } else if (n < sizeof(buf) - 1) {
      buf[n++] = c;
    } else {
      n = 0;
    }
  }
}

// ======================= setup / loop =======================
void setup() {
  // Ampliar buffer RX del UART (de 256 B a 2048 B) para nunca perder comandos SET_TAG del backend
  Serial.setRxBufferSize(2048);
  Serial.begin(SERIAL_BAUD);
  delay(300);

  // 1. Buzzer (test_buzzer.ino: GPIO 16)
  pinMode(PIN_BUZZER, OUTPUT);
  physBuzzer(false);

  // 2. Ultrasónico HC-SR04 (test_ultrasonico_hcsr04.ino: TRIG=33, ECHO=32)
  pinMode(PIN_TRIG, OUTPUT);
  digitalWrite(PIN_TRIG, LOW);
  pinMode(PIN_ECHO, INPUT);

  // 3. Infrarrojos Habitación 1 y 2 (test_ir_hab1/2.ino: GPIO 34 y 35)
  //    Lectura continua con filtro de duración mínima (IR_CONFIRM_MS) en sampleBoxSensors()
  pinMode(PIN_IR_ROOM1, INPUT);
  pinMode(PIN_IR_ROOM2, INPUT);

  // 4. Servos 1, 2 y 3: se posicionan uno por uno en reposo {120, 45, 45} y se desconecta
  //    su PWM (detach) para que NO consuman corriente al mismo tiempo ni tiemblen en reposo.
  ESP32PWM::allocateTimer(0);
  ESP32PWM::allocateTimer(1);
  ESP32PWM::allocateTimer(2);
  servosToRestSilent();

  loadDemoTags();

  // 5. RFID RC522 (test_rfid_rc522.ino: SS=5, SCK=18, MOSI=23, MISO=19, RST=22)
  SPI.begin(PIN_RFID_SCK, PIN_RFID_MISO, PIN_RFID_MOSI, PIN_RFID_SS);
  reinitRfid();
  if (!rfidPresent) {
    delay(150);
    reinitRfid();
  }
  byte v = rfid.PCD_ReadRegister(MFRC522::VersionReg);

  // 6. DHT11 (test_dht11.ino: GPIO 4 con INPUT_PULLUP + dht.begin() + 2s estabilización)
  pinMode(PIN_DHT, INPUT_PULLUP);
  dht.begin();
  delay(2000);
  readDhtNow();
  tDht = millis();

  stateStart = millis();

  // Emitir evento BOOT por Serial JSON para que el backend sincronice las etiquetas y solicitudes
  {
    JsonDocument doc;
    JsonObject d = beginEvent(doc, "BOOT");
    d["fw"] = "3.1.0";
    d["tags"] = tagCount;
    sendDoc(doc, false);
  }
  if (!rfidPresent) emitError("RC522 no detectado");

  localBanner("\n==============================================================");
  localBanner("  MEDTRACK 360 - PRUEBA INTEGRAL DEL MONTAJE (MODO LOCAL)");
  localBanner("==============================================================");
  localBanner("Pines activos (basados en firmware/tests/*):");
  localBanner("  - RFID RC522 : SS=5, SCK=18, MOSI=23, MISO=19, RST=22 -> %s (0x%02X)",
              rfidPresent ? "DETECTADO OK" : "ERROR: NO DETECTADO", v);
  localBanner("  - DHT11      : GPIO %d -> %s (Temp=%.1f C, Hum=%.0f %%)",
              PIN_DHT, dhtOk ? "LECTURA OK" : "SIN RESPUESTA AUN", tempC, humidity);
  localBanner("  - HC-SR04    : TRIG=GPIO %d | ECHO=GPIO %d | Umbral < %.1f cm",
              PIN_TRIG, PIN_ECHO, DETECT_CM);
  localBanner("  - IR Cajas   : Hab 1 = GPIO %d | Hab 2 = GPIO %d (activo en LOW)",
              PIN_IR_ROOM1, PIN_IR_ROOM2);
  localBanner("  - Servos     : S1(G25)=120° reposo/0° abierto | S2(G26)=45°/0° | S3(G27)=45°/0°");
  localBanner("  - Buzzer     : GPIO %d", PIN_BUZZER);
  localBanner("--------------------------------------------------------------");
  localBanner("Atajos en Monitor Serial (escribe y presiona Enter):");
  localBanner("  '1' = Forzar proximo RFID a HABITACION 1 (Servo 2 -> IR 1)");
  localBanner("  '2' = Forzar proximo RFID a HABITACION 2 (Servo 3 -> IR 2)");
  localBanner("  'r' = Forzar proximo RFID a REVISION (4 s tras ultrasonico -> Buzzer)");
  localBanner("  'a' = Modo automatico | 's' = Ver estado sensores | 'x' = Reiniciar ciclo");
  localBanner("==============================================================");
  localBanner("Listo: acerca un medicamento (tarjeta/llavero) al RFID RC522...\n");
}

void loop() {
  pollSerial();
  updateServosDetach();
  sampleDistance();
  sampleDhtBackground();
  sampleBoxSensors();
  updateBuzzer();
  runFsm();

  unsigned long now = millis();
  if (now - tTele >= TELEMETRY_MS) {
    tTele = now;
    sendTelemetry();
  }
}
