// MEDTRACK 360 - Configuracion del firmware principal (ESP32).
// Parametros y pines tomados directamente de firmware/tests/* (sin sensor PIR).
#pragma once

// ---------------- Identidad y Modo ----------------
#define DEVICE_ID "medtrack-esp32-01"
#define SERIAL_BAUD 115200

// 1 = Modo prueba local en Monitor Serial de Arduino IDE (mensajes claros paso a paso,
//     no requiere la pagina web ni que un medicamento haya sido solicitado desde el backend).
// 0 = Modo conectado a la pagina web / backend (protocolo JSON por Serial/Wi-Fi + logs con '#').
#define STANDALONE_LOCAL_MODE 0

// ---------------- Pines (exactos a firmware/tests/*) ----------------
#define PIN_SERVO1 25       // Servo 1: Empujador (alimenta la banda)      120 = reposo | 0 = abierto
#define PIN_SERVO2 26       // Servo 2: Compuerta Habitacion 1             45  = reposo | 0 = abierto
#define PIN_SERVO3 27       // Servo 3: Compuerta Habitacion 2             45  = reposo | 0 = abierto
#define PIN_RFID_SS 5
#define PIN_RFID_SCK 18
#define PIN_RFID_MOSI 23
#define PIN_RFID_MISO 19
#define PIN_RFID_RST 22
#define PIN_DHT 4           // DHT11 en GPIO 4 (con INPUT_PULLUP, igual que test_dht11.ino)
#define PIN_BUZZER 16       // Buzzer activo en HIGH (GPIO 16)
#define PIN_TRIG 33         // HC-SR04 TRIG = GPIO 33 (igual que test_ultrasonico_hcsr04.ino)
#define PIN_ECHO 32         // HC-SR04 ECHO = GPIO 32 (usar divisor a 3.3V)
#define PIN_IR_ROOM1 34     // Infrarrojo caja Habitacion 1 (solo entrada, activo en LOW)
#define PIN_IR_ROOM2 35     // Infrarrojo caja Habitacion 2 (solo entrada, activo en LOW)

#define DHT_TYPE DHT11

// ---------------- Logica de sensores ----------------
#define IR_ACTIVE_LOW 1            // 1 = LOW significa paquete detectado en la caja
#define SENSOR_POLL_MS 20UL        // muestreo de los IR en reposo
#define IR_CONFIRM_MS 25UL         // pulso continuo minimo (25 ms) para filtrar picos EMI de servos sin perder cajas rapidas
#define IR_SERVO_BLANK_MS 180UL    // ventana de inmunidad al arrancar un servo para ignorar ruido electrico en GPIO 34/35
#define IR_WAIT_TIMEOUT_MS 30000UL // tiempo maximo (30 s) esperando confirmacion IR antes de cerrar compuerta por seguridad

// ---------------- Wi-Fi (desactivado para prueba local con Arduino) ----------------
#define USE_WIFI 0               // 0 = solo local / Serial
#define WIFI_SSID "iLuis"
#define WIFI_PASS "12334567"
#define BACKEND_URL "http://172.20.10.3:3001/api/iot/events"
#define DEVICE_KEY "medtrack-dev-key"
#define WIFI_TELEMETRY_MS 2000UL
#define WIFI_HTTP_TIMEOUT_MS 2500
#define WIFI_RETRY_MS 10000UL
#define WIFI_BACKOFF_MS 5000UL

// ---------------- Ultrasonico HC-SR04 (test_ultrasonico_hcsr04.ino) ----------------
#define DETECT_CM 5.0f           // paquete detectado si distancia < 5.0 cm
#define DETECT_CONFIRM 1         // 1 sola lectura (< 5 cm) basta para capturar cajas rapidas
#define DIST_SAMPLE_MS 20UL      // muestreo ultra-rapido cada 20 ms cuando el paquete viaja en banda
#define DIST_IDLE_SAMPLE_MS 350UL // muestreo en tiempo real mientras esta en espera (sin frenar el RFID)
#define ECHO_TIMEOUT_US 8000UL   // 8000 us (~135 cm max) para no bloquear el loop si no hay eco

// ---------------- RFID ----------------
#define RFID_POLL_MS 35UL        // escaneo rapido (~28 veces/segundo) para lectura instantanea
#define RFID_COOLDOWN_MS 1000UL  // pausa tras terminar un ciclo antes de leer otra tarjeta
#define RFID_REFRESH_MS 4000UL   // auto-recuperacion silenciosa del RC522 cada 4 s en IDLE ante ruido EMI

// ---------------- Tiempos del flujo (en milisegundos) ----------------
// 1. RFID detecta medicamento -> cuenta regresiva para medir temperatura con DHT11
#define TEMP_MEASURE_COUNTDOWN_MS 3000UL
// 2. Despues de tomar la decision -> margen de 2 segundos antes de accionar el Servo 1
#define PRE_SERVO1_DELAY_MS       2000UL
// 3. Tiempo que el Servo 1 permanece en 0 grados (abierto/empujando) antes de volver a 120 (reposo)
#define SERVO1_PUSH_HOLD_MS       1000UL
//    Tiempo que se mantiene activo el PWM de un servo tras ordenar un movimiento (sin bloquear el loop!)
#define SERVO_PWM_HOLD_MS         320UL
// 4. Si fue RECHAZADO (Revision): cuando el ultrasonico detecta el paquete (< 8 cm),
//    cuenta regresiva de 4 segundos antes de accionar el Buzzer
#define REVIEW_COUNTDOWN_MS       4000UL
// 5. Duracion del patron de alarma del Buzzer (3 s con pitidos cada 250 ms, igual a test_buzzer.ino)
#define ALARM_MS                  3000UL
#define BUZZER_BEEP_MS            250UL
#define RFID_BEEP_MS              150UL   // pitido corto de confirmacion cuando el RFID detecta un medicamento
#define BUZZER_ACTIVE_HIGH        1
// 6. Si fue APROBADO (Hab 1 o Hab 2): tras activarse el IR de la caja, breve margen para que
//    termine de entrar el paquete antes de cerrar la compuerta (Servo 2 o 3 a 45 grados)
#define IR_CLOSE_DELAY_MS         600UL

// ---------------- Angulos de Servos (test_servo1/2/3.ino) ----------------
// Servo 1 (GPIO 25): 120 = reposo | 0 = abierto
// Servo 2 (GPIO 26):  45 = reposo | 0 = abierto
// Servo 3 (GPIO 27):  45 = reposo | 0 = abierto
#define SERVO_REST_ANGLES  {120, 50, 50}
#define SERVO_OPEN_ANGLES  {0, 15, 15}

// ---------------- Telemetria y muestreo DHT11 ----------------
#define TELEMETRY_MS 400UL       // telemetria fluida en tiempo real (~2.5 veces/segundo)
#define DHT_SAMPLE_MS 5000UL     // lectura ambiental cada 5 s en IDLE (no interfiere con el RFID ni la banda)

// ---------------- Validacion local de medicamentos ----------------
// En modo local (STANDALONE_LOCAL_MODE = 1), REQUIRE_ACTIVE_REQUEST = 0 para que puedas probar
// pasando cualquier tarjeta directamente en el montaje sin depender de la pagina web.
// Ademas, si pasas una tarjeta cuyo UID no este en DEMO_TAGS, se alterna automaticamente
// entre Habitacion 1, Habitacion 2 y Revision (o puedes registrar/forzar modo por Monitor Serial).
#define REQUIRE_ACTIVE_REQUEST 1

// Rango de temperatura valido por defecto para prueba local (ambiente normal: 15 C a 32 C)
#define DEFAULT_TARGET_TEMP_C  24.0f
#define DEFAULT_TEMP_TOL_C     8.0f

// ---------------- Tags configurados (los 4 medicamentos oficiales del montaje) ----------------
#define MAX_TAGS 16
// uid, nombre, tempObjetivo (°C), tolerancia (°C), habitacion (1 o 2), requested
#define DEMO_TAGS \
  {"D6 90 16 9E", "Loratadina 45g (Rojo)",    24.0f, 8.0f, 1, true}, \
  {"F7 9B 2E 00", "Amoxicilina 25g (Verde)",  24.0f, 8.0f, 2, true}, \
  {"06 D6 F0 06", "Acetaminofen 15g (Morado)", 24.0f, 8.0f, 1, true}, \
  {"FF 62 10 28", "Ibuprofeno 35g (Rojo)",    24.0f, 8.0f, 2, true}
