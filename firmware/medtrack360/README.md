# MEDTRACK 360 — Firmware ESP32

Firmware para ESP32 compatible con **Arduino IDE**, diseñado bajo una máquina de estados finita (FSM) no bloqueante (`millis()`):
`IDLE -> INSPECTION -> DECISION -> DISPATCH | ALARM`.

Opera de forma autónoma con 4 tags demo precargados (`CONTRATO.md` §6) y se integra con el backend por **Serial (115200 baud, JSON por línea)** y opcionalmente por **Wi-Fi HTTP POST** (`USE_WIFI = 1`).

---

## 1. Tabla de pines (ESP32)

| Componente | Señal | GPIO ESP32 | Notas |
|---|---|---|---|
| **Servo 1** | Señal PWM | `25` | Empujador / Alimentación hacia la banda transportadora |
| **Servo 2** | Señal PWM | `26` | Compuerta de desvío a Habitación 1 |
| **Servo 3** | Señal PWM | `27` | Compuerta de desvío a Habitación 2 |
| **RFID RC522** | `SS (SDA)` | `5` | Chip Select SPI |
| **RFID RC522** | `SCK` | `18` | Reloj SPI |
| **RFID RC522** | `MOSI` | `23` | Datos MOSI |
| **RFID RC522** | `MISO` | `19` | Datos MISO |
| **RFID RC522** | `RST` | `22` | Reset RC522 (alimentar a **3.3 V**) |
| **DHT11** | `DATA` | `4` | Usar resistencia pull-up de 4.7–10 kΩ si el módulo no la incluye |
| **Buzzer** | `+` / Señal | `16` | Activo en alto por defecto (`BUZZER_ACTIVE_HIGH 1`) |
| **HC-SR04** | `TRIG` | `32` | Salida de disparo |
| **HC-SR04** | `ECHO` | `33` | **¡ECHO es 5 V!** Usar divisor resistivo (p. ej. 1 kΩ + 2 kΩ) a 3.3 V |
| **Sensor Infrarrojo 1** | `OUT` | `34` | Caja Habitación 1 (`IR_ACTIVE_LOW 1`, `LOW` = paquete detectado) |
| **Sensor Infrarrojo 2** | `OUT` | `35` | Caja Habitación 2 (`IR_ACTIVE_LOW 1`, `LOW` = paquete detectado) |
| **Sensor de Movimiento PIR** | `OUT` | `17` | Caja de Revisión (`PIR_ACTIVE_HIGH 1`, `HIGH` = paquete en revisión → acciona Buzzer) |

---

## 2. Librerías necesarias (Arduino IDE)

1. **Core de placa**: `esp32` by Espressif Systems (Gestor de tarjetas). Seleccionar placa **ESP32 Dev Module** (o la variante correspondiente).
2. **Librerías** (Gestor de bibliotecas de Arduino IDE):
   - **MFRC522** (by GithubCommunity)
   - **ESP32Servo** (by Kevin Harrington / John K. Bennett)
   - **DHT sensor library** (by Adafruit)
   - **Adafruit Unified Sensor** (by Adafruit, dependencia de DHT)
   - **ArduinoJson** (by Benoit Blanchon — **versión 7.x**; v6 no es compatible con `JsonDocument` / `.to<T>()`)

---

## 3. Flujo de la FSM y lógica de sensores

1. **`IDLE` / `INSPECTION` (Estación de alimentación)**:
   - Cuando se coloca un medicamento en la estación de alimentación, el lector **RFID RC522** lee su UID (`RFID_READ`), el **DHT11** (`GPIO 4`) toma la lectura de temperatura y humedad (`TEMP_MEASURED`) y pasa a `DECISION`.
2. **`DECISION` (Validación + Empuje con Servo 1)**:
   - Evalúa las reglas de negocio:
     1. Tag no registrado (`curIdx < 0`) → `REVIEW` (`UNKNOWN_TAG`).
     2. Sin solicitud activa (`!requested && !isExpected`) → `REVIEW` (`NOT_REQUESTED`).
     3. Temperatura dentro de tolerancia (`|tempC - targetTempC| <= tempToleranceC`) → `DELIVERED` (`room = 1 | 2`).
     4. Temperatura fuera de rango → `REVIEW` (`TEMP_OUT_OF_RANGE`).
   - Emite `INSPECTION_RESULT` y **gira el Servo 1 (`GPIO 25`) a `0°` (abierto)** para empujar el medicamento hacia la banda transportadora (regresando a `120°` en reposo tras `PUSH_HOLD_MS`).
3. **`DISPATCH`** (`status = DELIVERED`):
   - Cuando el **HC-SR04** (`GPIO 32/33`) detecta la llegada del paquete a la zona de compuertas (`PACKAGE_DETECTED`), abre a `0°` el **Servo 2** (`GPIO 26`, Habitación 1) o **Servo 3** (`GPIO 27`, Habitación 2).
   - Cuando el **Sensor Infrarrojo** correspondiente (`GPIO 34` para Habitación 1 o `GPIO 35` para Habitación 2) detecta la caída en la caja de la habitación, emite `IR_TRIGGERED`, espera `DISPATCH_HOLD_MS`, regresa el servo de compuerta a `45°` (reposo) y finaliza el ciclo.
4. **`ALARM`** (`status = REVIEW`, **sin servo de revisión**):
   - **Los Servos 2 y 3 permanecen cerrados en reposo (`45°`)**. El medicamento recorre toda la banda hasta caer al final dentro de la **Caja de Revisión**.
   - Cuando el **Sensor de Movimiento PIR** (`GPIO 17`) ubicado en la Caja de Revisión detecta la caída, emite `MOTION_DETECTED` (`{tag, detected: true, reason}`) y **acciona el Buzzer** (`GPIO 16`) durante `ALARM_MS` (3 s).

---

## 4. Fijar el puerto COM en Windows

Para evitar que Windows cambie el número de puerto COM entre reinicios o puertos USB:

1. Conecta el ESP32 siempre al mismo puerto USB y abre **Administrador de dispositivos** (`devmgmt.msc`) → **Puertos (COM y LPT)**.
2. Identifica el adaptador USB-Serial (CP210x / CH340 / FTDI), haz clic derecho → **Propiedades** → **Configuración de puerto** → **Opciones avanzadas...** → **Número de puerto COM**.
3. Asigna un puerto fijo (por ejemplo, `COM3` o `COM5`) y acepta.
4. En **Arduino IDE**: *Herramientas → Puerto → COMx*.
5. En **MEDTRACK 360 (Admin → Serial)**: selecciona el mismo puerto `COMx` a `115200` baud y pulsa **Conectar** (o configura `autoConnect` en ajustes).

---

## 5. Pruebas rápidas y conexión con el backend

### Prueba sin hardware (`SIM_SENSORS`)
1. En `config.h`, cambia `#define SIM_SENSORS 1` y sube el firmware.
2. En el Monitor Serie (115200) verás inmediatamente el evento `BOOT`, telemetría cada `1000 ms` y ciclos simulados cada `SIM_PERIOD_MS` (12 s) alternando casos OK (con confirmación IR simulada), temperatura fuera de rango y tag desconocido (con detección de movimiento PIR simulada en caja de revisión + Buzzer).
3. Puedes probar comandos manuales desde el Monitor Serie:
   - `{"cmd":"PING"}` → responde evento `PONG`.
   - `{"cmd":"PAUSE"}` / `{"cmd":"RESUME"}` → detiene/reanuda FSM y actuadores.
   - `{"cmd":"SET_TAG","tag":"A1 B2 C3 D4","name":"Paracetamol 500","targetTempC":24,"tempToleranceC":4,"room":1,"requested":true}`

### Prueba con el backend por Serial
1. Cierra el Monitor Serie de Arduino IDE (solo un programa puede abrir el puerto COM a la vez).
2. Inicia el backend NestJS (puerto `3001`) y desde el panel Admin conecta el puerto `COMx` a `115200` baud.
3. El backend sincronizará automáticamente los medicamentos activos mediante `CLEAR_TAGS` + `SET_TAG`.

### Respaldo por Wi-Fi HTTP (`USE_WIFI 1`)
1. En `config.h`, configura:
   ```cpp
   #define USE_WIFI 1
   #define WIFI_SSID "TU_SSID"
   #define WIFI_PASS "TU_CLAVE"
   #define BACKEND_URL "http://<IP_DEL_PC>:3001/api/iot/events"
   #define DEVICE_KEY "<DEVICE_API_KEY_DEL_BACKEND>"
   ```
2. El ESP32 enviará telemetría HTTP cada `2000 ms` y eventos inmediatos en segundo plano (núcleo 0, sin bloquear la FSM), procesando el arreglo `commands` devuelto por el servidor.
