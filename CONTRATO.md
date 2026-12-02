# MEDTRACK 360 — Contrato compartido entre agentes (v3: Sin HX711/Peso ni PIR, con 2 IR + Cuenta regresiva de 4s para Buzzer)

Raíz: `medtrack-360/`
- `medtrack-360/` → **Frontend** TanStack Start + React 19 + R3F (gemelo digital 3D).
- `backend/` → **NestJS + Prisma 6 + PostgreSQL local**. Puerto **3001**, prefijo global `/api`.
- `firmware/medtrack360/medtrack360.ino` (+ `config.h`, `README.md`) → **Arduino IDE** (ESP32).
- `backend/src/telegram/**` → módulo Telegram.

## 1. Pines ESP32 (fijos)
- `Servo 1` (Empujador / Alimentación a la banda transportadora): **GPIO 25** (`120°` = reposo, `0°` = abierto)
- `Servo 2` (Compuerta Habitación 1): **GPIO 26** (`45°` = reposo, `0°` = abierto)
- `Servo 3` (Compuerta Habitación 2): **GPIO 27** (`45°` = reposo, `0°` = abierto)
- *(No hay servo para revisión: cuando un paquete va a revisión, Servo 1 lo empuja a la banda y los Servos 2 y 3 permanecen cerrados para que caiga al final de la banda en la Caja de Revisión).*
- `RFID SDA/SS`: **GPIO 5**
- `RFID SCK`: **GPIO 18**
- `RFID MOSI`: **GPIO 23**
- `RFID MISO`: **GPIO 19**
- `RFID RST`: **GPIO 22**
- `DHT11 DATA`: **GPIO 4**
- `Buzzer`: **GPIO 16**
- `HC-SR04 TRIG`: **GPIO 33**
- `HC-SR04 ECHO`: **GPIO 32** (umbral `< 8.0 cm`)
- `Sensor Infrarrojo 1` (Caja Habitación 1): **GPIO 34** (activo en LOW por defecto: `0` = paquete detectado en caja Hab. 1)
- `Sensor Infrarrojo 2` (Caja Habitación 2): **GPIO 35** (activo en LOW por defecto: `0` = paquete detectado en caja Hab. 2)

*(Nota: Se descartaron por completo el módulo HX711, la celda de carga/sensor de peso y el sensor de movimiento PIR. Para la Caja de Revisión, cuando el ultrasónico HC-SR04 detecta un paquete rechazado `< 8 cm`, inicia una cuenta regresiva de 4 segundos y al terminar acciona el Buzzer en GPIO 16).*

## 2. Formato del UID RFID
Cadena hexadecimal MAYÚSCULAS separada por espacios: `"A1 B2 C3 D4"` (4 o 7 bytes). Normalizar siempre (`trim`, mayúsculas, espacios simples) en backend y firmware.

## 3. Modelo de datos (Prisma / Postgres, BD `medtrack360`) — SIN PESO
- `User` {id, username unique, passwordHash(bcrypt), role: ADMIN|NURSE, displayName, active, telegramChatId? unique}
- `Session` {id (sid aleatorio 32 bytes hex), userId, expiresAt, createdAt, lastSeenAt, userAgent?}
- `Medication` {id, name, rfidTag unique, targetTempC Float, tempToleranceC Float, room Int (1|2), stock Int, active} *(eliminados `targetWeightG` y `weightToleranceG`)*
- `MedRequest` {id, medicationId, requestedById, quantity, room, status: PENDING|IN_TRANSIT|DELIVERED|REVIEW|CANCELLED, source: WEB|TELEGRAM, createdAt, updatedAt, note?}
- `Inspection` {id, rfidTag, medicationId?, requestId?, tempC Float, humidity Float?, room Int?, irConfirmed Boolean @default(false), status: DELIVERED|REVIEW, reason?(TEMP_OUT_OF_RANGE|UNKNOWN_TAG|NOT_REQUESTED), createdAt} *(eliminados `weightG` y `motionDetected`)*
- `DeviceEvent` {id, type, payload Json, createdAt}
- `Setting` {key pk, value Json}: `systemEnabled` (bool, default true), `telegramEnabled` (bool, default true), `serial` ({path, baudRate, autoConnect}).

Regla de decisión (la aplica el firmware localmente y el backend la re-valida al guardar):
1. Si el tag no existe ⇒ `REVIEW` (`UNKNOWN_TAG`).
2. Si el medicamento no tiene solicitud activa (`!requested`) ⇒ `REVIEW` (`NOT_REQUESTED`).
3. Si `|temp - targetTempC| <= tempToleranceC` ⇒ `DELIVERED` (Servo 1 empuja a la banda; al llegar a la zona de compuertas detectado por HC-SR04 se abre Servo 2 para Habitación 1 o Servo 3 para Habitación 2, y se confirma caída con el Sensor Infrarrojo `IR_ROOM1` o `IR_ROOM2`).
4. Si falla validación (tag desconocido, no solicitado o temperatura fuera de rango) ⇒ `REVIEW` (Servo 1 empuja a la banda y **Servos 2 y 3 permanecen cerrados**; al detectarlo el **HC-SR04 (< 8 cm)** inicia una **cuenta regresiva de 4 segundos (`REVIEW_COUNTDOWN`)** mientras cae a la Caja de Revisión, y al cumplirse los 4 s **acciona el Buzzer**).

## 4. Protocolo ESP32 ⇄ PC (Serial 115200, 1 JSON por línea)
**ESP32 → backend** (campos comunes `deviceId:"medtrack-esp32-01"`, `ts` = millis):
- Telemetría cada 1000 ms:
  `{"type":"telemetry","state":"IDLE|INSPECTION|DECISION|DISPATCH|ALARM","distanceCm":12.3,"tempC":24.0,"humidity":55,"ir":[false,false],"countdownMs":0,"tag":null|"A1 B2 C3 D4","servos":[120,45,45],"buzzer":false,"paused":false,"wifi":true}`
- Eventos: `{"type":"event","event":<NOMBRE>,"data":{...}}` con NOMBRE ∈
  `BOOT`, `PACKAGE_DETECTED`{distanceCm}, `RFID_READ`{tag,known}, `TEMP_MEASURED`{tag,tempC,humidity}, `INSPECTION_RESULT`{tag,tempC,humidity,status:"DELIVERED|REVIEW",reason,room}, `SERVO_MOVED`{servo:1|2|3,angle,room?}, `IR_TRIGGERED`{room:1|2,tag,detected:true}, `REVIEW_COUNTDOWN`{tag,ms:4000,reason}, `BUZZER`{on:true|false,reason}, `STATE_CHANGED`{from,to}, `PAUSED`{paused}, `ERROR`{message}.
**backend → ESP32** (líneas JSON):
- `{"cmd":"SET_TAG","tag":"A1 B2 C3 D4","name":"Paracetamol 500","targetTempC":24,"tempToleranceC":4,"room":1,"requested":true}`
- `{"cmd":"CLEAR_TAGS"}`, `{"cmd":"PAUSE"}`, `{"cmd":"RESUME"}`, `{"cmd":"PING"}` (responde `PONG`), `{"cmd":"EXPECT","tag":"...","requestId":N}`.

## 5. `LiveState` (Backend → Frontend SSE / REST)
```json
{"connection":{"mode":"serial|wifi|sim|none","path":"COM3","connected":true,"lastSeen":"ISO"},
 "systemEnabled":true,"telegramEnabled":true,
 "device":{"state":"IDLE","distanceCm":0,"tempC":0,"humidity":0,"ir":[false,false],"countdownMs":0,"tag":null,"servos":[120,45,45],"buzzer":false,"paused":false},
 "currentPackage":{"tag":"A1 B2 C3 D4","medication":"Paracetamol 500"|null,"requestId":1|null,"tempC":null|24,"humidity":null,"room":1|null,"irConfirmed":false,"countdownMs":0,"status":"IN_PROGRESS|DELIVERED|REVIEW","reason":null}|null,
 "counters":{"room1":0,"room2":0,"review":0},
 "recentEvents":[{"at":"ISO","event":"RFID_READ","data":{}}]}
```

## 6. Datos semilla (sin peso)
Usuarios: `admin/admin123` (ADMIN), `enfermera1/enfermera123`, `enfermera2/enfermera123` (NURSE).
Medicamentos (únicos 4 medicamentos oficiales):
1. `D6 90 16 9E` Loratadina 45g (Rojo) — 24 °C ±4, Hab 1, stock 10
2. `F7 9B 2E 00` Amoxicilina 25g (Verde) — 24 °C ±4, Hab 2, stock 10
3. `06 D6 F0 06` Acetaminofen 15g (Morado) — 24 °C ±4, Hab 1, stock 10
4. `FF 62 10 28` Ibuprofeno 35g (Rojo) — 24 °C ±4, Hab 2, stock 10
