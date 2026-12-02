# MEDTRACK 360

Sistema ciberfísico IoT de **clasificación, trazabilidad y monitoreo hospitalario de medicamentos** con gemelo digital 3D en tiempo real, backend NestJS + PostgreSQL, bot de Telegram y firmware embebido en **ESP32 (Arduino IDE)**.

> **Video demostrativo:** [Ver en YouTube](https://www.youtube.com/watch?v=NFsLgU3A9xE)

---

## Estructura del Repositorio

```text
.
├── backend/                     # API REST + SSE (NestJS 11, Prisma 6, PostgreSQL, Serial, Bot Telegram)
├── medtrack-360/                # Frontend + Gemelo Digital 3D (TanStack Start, React 19, Three.js / R3F)
├── firmware/
│   ├── medtrack360/             # Firmware principal ESP32 (medtrack360.ino + config.h)
│   ├── registro_experimental/   # Sketch de caracterización metrológica y registros experimentales
│   └── tests/                   # Sketches unitarios por sensor y actuador
├── Video/                       # Enlace al video educativo y subtítulos (.srt)
├── CONTRATO.md                  # Especificación de protocolo Serial/JSON, pines y modelo de datos
└── README.md
```

---

## Arquitectura y Flujo del Proceso

1. **Identificación (RFID RC522):** Al acercar el medicamento, el ESP32 lee su UID, emite un pitido corto de confirmación (`150 ms`) y envía `RFID_READ`.
2. **Inspección ambiental (DHT11):** Tras 3 s de estabilización se miden temperatura y humedad (`TEMP_MEASURED`) y se evalúa la regla de decisión:
   - Etiqueta registrada, solicitud activa y temperatura dentro de tolerancia (`|T - T_obj| <= tolerancia`) → **`DELIVERED`** (Habitación 1 o Habitación 2).
   - Etiqueta desconocida, medicamento no solicitado o temperatura fuera de rango → **`REVIEW`** (Caja de Revisión).
3. **Alimentación a la banda (Servo 1 — GPIO 25):** Empuja el medicamento hacia la banda transportadora (`120° → 0° → 120°`).
4. **Detección en banda (HC-SR04 — GPIO 33/32):** Al detectar la caja (`< 8.0 cm`):
   - **Aprobado:** Abre la compuerta correspondiente (**Servo 2** para Habitación 1 o **Servo 3** para Habitación 2) y espera confirmación del **sensor infrarrojo (IR 1 / IR 2)** con filtro anti-EMI de `25 ms` antes de cerrar la compuerta.
   - **Revisión:** Mantiene ambas compuertas cerradas para que caiga al final de la banda, inicia una cuenta regresiva de **4 s** y acciona la alarma sonora del **Buzzer (GPIO 16)** durante `3 s`.
5. **Gemelo Digital y Notificaciones:** Toda la telemetría y eventos fluyen en tiempo real por **Serial USB (`115200 baud`) → NestJS → SSE** hacia el gemelo digital 3D y notificaciones automáticas por **Telegram**.

---

## Pines del ESP32

| Componente | Pines ESP32 | Detalle |
|---|---|---|
| **RFID RC522** | `SS=5`, `SCK=18`, `MOSI=23`, `MISO=19`, `RST=22` | SPI 3.3 V con auto-recuperación por `RST` |
| **DHT11** | `DATA=GPIO 4` | Temperatura y humedad ambiental |
| **HC-SR04** | `TRIG=GPIO 33`, `ECHO=GPIO 32` | Detección `< 8.0 cm` (usar divisor resistivo a 3.3 V en ECHO) |
| **IR Habitación 1 / 2** | `GPIO 34` / `GPIO 35` | Activo en `LOW`, filtro de pulso mínimo `25 ms` |
| **Servo 1 (Empujador)** | `GPIO 25` | `120°` reposo / `0°` empuje |
| **Servo 2 (Habitación 1)** | `GPIO 26` | `50°` reposo / `15°` abierto |
| **Servo 3 (Habitación 2)** | `GPIO 27` | `50°` reposo / `15°` abierto |
| **Buzzer** | `GPIO 16` | Pitido corto en RFID (`150 ms`) + alarma de revisión (`3 s`) |

---

## Catálogo de Medicamentos (Tags Oficiales)

| UID RFID | Medicamento | Color | Habitación por defecto |
|---|---|---|---|
| `D6 90 16 9E` | Loratadina 45g | Rojo | Habitación 1 |
| `F7 9B 2E 00` | Amoxicilina 25g | Verde | Habitación 2 |
| `06 D6 F0 06` | Acetaminofen 15g | Morado | Habitación 1 |
| `FF 62 10 28` | Ibuprofeno 35g | Rojo | Habitación 2 |

---

## Instalación y Puesta en Marcha

### Requisitos previos
- **Node.js** 20+ y **npm**
- **PostgreSQL** 15+ (base de datos `medtrack360`)
- **Arduino IDE** con soporte de placas **ESP32** y librerías: `MFRC522`, `ESP32Servo`, `DHT sensor library`, `ArduinoJson`

### 1. Backend (`backend/`)

```bash
cd backend
cp .env.example .env
# Editar .env con DATABASE_URL, SESSION_SECRET y opcionalmente TELEGRAM_BOT_TOKEN
npm install
npx prisma migrate deploy
npx prisma db seed
npm run build
npm run start:prod
```

El backend queda disponible en `http://localhost:3001/api`.

**Usuarios semilla:**
- Administrador: `admin` / `admin123`
- Enfermería: `enfermera1` / `enfermera123` · `enfermera2` / `enfermera123`

**Comandos del Bot de Telegram:**
- `/start` — Menú interactivo con selección de medicamento y habitación
- `/pedir <medicamento> <cantidad> [hab 1|2]` — Solicitar despacho a una habitación específica
- `/estado` — Consultar estado de pedidos y sensores

### 2. Frontend / Gemelo Digital 3D (`medtrack-360/`)

```bash
cd medtrack-360
npm install
npm run dev
```

La interfaz web queda disponible en `http://localhost:8081`:
- `/` — Gemelo digital 3D y telemetría en vivo
- `/solicitudes` — Gestión de solicitudes de medicamentos por enfermería
- `/estado` — Estado de habitaciones e historial de entregas
- `/admin` — Conexión serial (`COMx`), catálogo RFID, usuarios y control del dispositivo

### 3. Firmware ESP32 (`firmware/medtrack360/`)

1. Abrir `firmware/medtrack360/medtrack360.ino` en **Arduino IDE**.
2. Seleccionar la placa **ESP32 Dev Module** y el puerto `COM` correspondiente.
3. Compilar y subir el firmware al ESP32.
4. Cerrar el Monitor Serial de Arduino IDE y conectar el puerto `COM` desde el panel `/admin` (a `115200 baud`).

---

## Autores

Proyecto desarrollado para la asignatura **Automatización y Control de Procesos** — Facultad de Inteligencia Artificial e Ingenierías, Universidad de Caldas.
