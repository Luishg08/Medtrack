# Pruebas Individuales de Componentes — MEDTRACK 360 (ESP32)

Cada carpeta dentro de `firmware/tests/` contiene un sketch `.ino` independiente para Arduino IDE.

## Aislamiento garantizado
1. **Separación de archivos:** Cada `.ino` está en su propia carpeta homónima (`tests/<nombre>/<nombre>.ino`), fuera de `firmware/medtrack360/`, para que Arduino IDE no los concatene ni altere el firmware principal.
2. **Aislamiento eléctrico por software:** Cada sketch inicializa **únicamente** el/los GPIO del componente que se va a probar. Todos los demás pines del ESP32 permanecen en su estado por defecto de alta impedancia (`INPUT`), por lo que puedes cargar cualquiera de estas pruebas con toda la maqueta conectada sin mover otros servos, sin disparar el buzzer ni interferir con otros sensores.

## Lista de sketches (Monitor Serial a `115200` baudios)

| Carpeta / Sketch | Componente probado | Pines utilizados | Qué hace |
|---|---|---|---|
| `test_servo1/test_servo1.ino` | Servo 1 (Empujador / Alimentación a banda) | `GPIO 25` | Alterna `120° (reposo) ↔ 0° (abierto)` cada 2.5 s o recibe ángulo `0..180` / `'a'` por Serial. |
| `test_servo2/test_servo2.ino` | Servo 2 (Compuerta Habitación 1) | `GPIO 26` | Alterna `45° (reposo) ↔ 0° (abierto)` cada 2.5 s o recibe ángulo `0..180` / `'a'` por Serial. |
| `test_servo3/test_servo3.ino` | Servo 3 (Compuerta Habitación 2) | `GPIO 27` | Alterna `45° (reposo) ↔ 0° (abierto)` cada 2.5 s o recibe ángulo `0..180` / `'a'` por Serial. |
| `test_rfid_rc522/test_rfid_rc522.ino` | Lector RFID RC522 | `SS=5, SCK=18, MOSI=23, MISO=19, RST=22` | Verifica `VersionReg` del chip SPI y muestra el UID en formato `"A1 B2 C3 D4"`. |
| `test_dht11/test_dht11.ino` | Sensor Ambiental DHT11 | `GPIO 4` | Lee temperatura (`°C`), humedad (`%`) e índice de calor cada 2.5 s. |
| `test_ultrasonico_hcsr04/test_ultrasonico_hcsr04.ino` | Sensor Ultrasónico HC-SR04 | `TRIG=32, ECHO=33` | Mide distancia en `cm` cada 300 ms e indica presencia `< 15 cm`. |
| `test_ir_hab1/test_ir_hab1.ino` | Sensor Infrarrojo 1 (Caja Hab. 1) | `GPIO 34` | Detecta obstáculo/paquete (`LOW` = detectado) en tiempo real. |
| `test_ir_hab2/test_ir_hab2.ino` | Sensor Infrarrojo 2 (Caja Hab. 2) | `GPIO 35` | Detecta obstáculo/paquete (`LOW` = detectado) en tiempo real. |
| `test_pir_revision/test_pir_revision.ino` | Sensor de Movimiento PIR (Caja Revisión) | `GPIO 17` | Detecta movimiento (`HIGH` = activo) sin encender el buzzer ni servos. |
| `test_buzzer/test_buzzer.ino` | Buzzer de Alarma | `GPIO 16` | Da 2 pitidos cortos al iniciar y responde a `'1'`, `'2'`, `'3'`, `'0'` por Serial. |

## Cómo usarlos en Arduino IDE
1. Abre **Arduino IDE** → `Archivo > Abrir...` y selecciona el `.ino` del componente que quieras validar.
2. Selecciona la placa **ESP32 Dev Module** y tu puerto `COM` (cierra o desconecta temporalmente el puerto en el panel `/admin` del backend si está usando el mismo `COM`).
3. Sube el sketch y abre el **Monitor Serial a `115200` baudios**.
4. Cuando termines tus pruebas individuales, vuelve a subir `firmware/medtrack360/medtrack360.ino`.
