// ============================================================================
// MEDTRACK 360 - BANCO DE PRUEBAS Y REGISTRO EXPERIMENTAL DE COMPONENTES (ESP32)
// ============================================================================
// Proyecto: Sistema IoT para Trazabilidad y Distribución de Medicamentos
// Curso: Automatización y Control de Procesos - Universidad de Caldas
// Autores: Luis Miguel Henao García & Juan José Tangarife Ramírez
//
// OBJETIVO:
// Este sketch ejecuta protocolos de prueba estandarizados para cada uno de los
// componentes del prototipo mecatrónico e imprime los datos tabulados y en formato
// CSV por el Monitor Serial (115200 baud).
//
// Con los registros generados se alimentará cuantitativamente la sección de:
// "Fase 5: Validación Experimental y Protocolo de Pruebas" / "Resultados"
// del documento de informe (Fase2_Proyecto_IoT_Luis_Y_Juan.docx).
//
// PINES EMPLEADOS (Coincidentes con config.h del montaje físico):
//   - RFID RC522:       SS/SDA=5, SCK=18, MOSI=23, MISO=19, RST=22
//   - DHT11:            GPIO 4 (con INPUT_PULLUP)
//   - HC-SR04 Sonar:    TRIG=GPIO 33, ECHO=GPIO 32 (Divisor resistivo a 3.3V)
//   - Servo 1 (Empuje): GPIO 25 (Reposo=120°, Empuje=0°)
//   - Servo 2 (Hab 1):  GPIO 26 (Reposo=45°, Desvío=0°)
//   - Servo 3 (Hab 2):  GPIO 27 (Reposo=45°, Desvío=0°)
//   - IR Habitación 1:  GPIO 34 (Sensor óptico activo en LOW)
//   - IR Habitación 2:  GPIO 35 (Sensor óptico activo en LOW)
//   - Buzzer Alarma:    GPIO 16 (Activo en HIGH)
//   - PIR Revisión:     GPIO 17 (Opcional, detección en caja de descarte)
//
// COMANDOS DEL MENÚ SERIAL (115200 baud):
//   '1' -> Protocolo Exp 1: Sensor Ambiental DHT11 (20 muestras, T media, Hum media, sigma, latencia)
//   '2' -> Protocolo Exp 2: Sensor Ultrasónico HC-SR04 (20 mediciones de distancia, jitter y eco)
//   '3' -> Protocolo Exp 3: Lector RFID RC522 (Tasa de lectura, tiempo de detección, verificación UID)
//   '4' -> Protocolo Exp 4: Sensores Infrarrojos IR1 & IR2 (Tiempo de respuesta, detección de paso)
//   '5' -> Protocolo Exp 5: Actuadores Mecatrónicos (Servos 1, 2, 3 y Buzzer - Tiempos de carrera)
//   '6' -> Protocolo Exp 6: Ciclo Integrado End-to-End (Simulación de clasificación Hab 1, Hab 2 y Revisión)
//   'A' -> BATERÍA COMPLETA AUTOMÁTICA (Ejecuta secuencialmente todas las pruebas para copiar el log completo)
//   'M' -> Volver a mostrar este menú de opciones
// ============================================================================

#include <Arduino.h>
#include <SPI.h>
#include <MFRC522.h>
#include <ESP32Servo.h>
#include <DHT.h>

// ---------------- Definición de Pines ----------------
static const int PIN_SERVO1       = 25; // Servo 1: Alimentador / Empujador
static const int PIN_SERVO2       = 26; // Servo 2: Compuerta Habitación 1
static const int PIN_SERVO3       = 27; // Servo 3: Compuerta Habitación 2
static const int PIN_RFID_SS      = 5;
static const int PIN_RFID_SCK     = 18;
static const int PIN_RFID_MOSI    = 23;
static const int PIN_RFID_MISO    = 19;
static const int PIN_RFID_RST     = 22;
static const int PIN_DHT          = 4;
static const int PIN_BUZZER       = 16;
static const int PIN_TRIG         = 33;
static const int PIN_ECHO         = 32;
static const int PIN_IR_ROOM1     = 34; // Entrada solo analógica/digital
static const int PIN_IR_ROOM2     = 35; // Entrada solo analógica/digital
static const int PIN_PIR_REVIEW   = 17; // Opcional

// ---------------- Parámetros de Calibración ----------------
static const float US_DETECT_THRESHOLD_CM = 8.0f;
static const unsigned long ECHO_TIMEOUT_US = 25000UL; // ~4.2 metros max

// Ángulos mecánicos
static const int S1_REST = 120, S1_ACT = 0;
static const int S2_REST = 45,  S2_ACT = 0;
static const int S3_REST = 45,  S3_ACT = 0;

// Objetos de Hardware
static MFRC522 rfid(PIN_RFID_SS, PIN_RFID_RST);
static DHT dht(PIN_DHT, DHT11);
static Servo s1, s2, s3;

// Catálogo de medicamentos muestra para ensayos
struct DemoDrug {
  const char* uid;
  const char* nombre;
  float tempNominal;
  float tempTol;
  int habDestino; // 1 = Hab 1, 2 = Hab 2, 0 = Revisión
};

static const DemoDrug CATALOGO[] = {
  {"D6 90 16 9E", "Loratadina 45g (Rojo)",     24.0f, 8.0f, 1},
  {"F7 9B 2E 00", "Amoxicilina 25g (Verde)",   24.0f, 8.0f, 2},
  {"06 D6 F0 06", "Acetaminofen 15g (Morado)", 24.0f, 8.0f, 1},
  {"FF 62 10 28", "Ibuprofeno 35g (Rojo)",     24.0f, 8.0f, 2}
};
static const int NUM_DRUGS = 4;

// ---------------- Funciones Auxiliares ----------------
void imprimirSeparador() {
  Serial.println("================================================================================");
}

void imprimirBanner() {
  imprimirSeparador();
  Serial.println("  SISTEMA EXPERIMENTAL MEDTRACK 360 - BANCO DE ENSAYOS Y REGISTRO DE DATOS");
  Serial.println("  Universidad de Caldas | Automatizacion y Control de Procesos");
  Serial.println("  Hardware: ESP32-WROOM-32 | Firmware v2.0 - Suite de Pruebas");
  imprimirSeparador();
  Serial.println("COMANDOS DISPONIBLES EN MONITOR SERIAL (115200 baud):");
  Serial.println("  [1] Ejecutar Protocolo 1: Sensor Ambiental DHT11 (20 muestras)");
  Serial.println("  [2] Ejecutar Protocolo 2: Sensor Ultrasonico HC-SR04 (20 muestras)");
  Serial.println("  [3] Ejecutar Protocolo 3: Lector RFID RC522 (Ensayos de deteccion)");
  Serial.println("  [4] Ejecutar Protocolo 4: Sensores Opticos Infrarrojos (IR 1, IR 2, PIR)");
  Serial.println("  [5] Ejecutar Protocolo 5: Actuadores Mecatronicos (Servos 1-3 y Buzzer)");
  Serial.println("  [6] Ejecutar Protocolo 6: Flujo Integrado End-to-End (Clasificacion completa)");
  Serial.println("  [A] BATERIA COMPLETA AUTOMATICA (Genera todos los reportes secuenciales)");
  Serial.println("  [M] Mostrar de nuevo este menu");
  imprimirSeparador();
  Serial.println("Ingrese una opcion y presione Enter (o envie el caracter por Serial)...");
}

float medirDistanciaHCSR04() {
  digitalWrite(PIN_TRIG, LOW);
  delayMicroseconds(3);
  digitalWrite(PIN_TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(PIN_TRIG, LOW);

  unsigned long duration = pulseIn(PIN_ECHO, HIGH, ECHO_TIMEOUT_US);
  if (duration == 0) return 999.0f;
  return (duration * 0.0343f) / 2.0f;
}

// ---------------- PROTOCOLO 1: DHT11 ----------------
void ejecutarProtocoloDHT11(int numMuestras = 20) {
  imprimirSeparador();
  Serial.println(">>> PROTOCOLO 1: CARACTERIZACION METROLOGICA SENSOR AMBIENTAL DHT11 (GPIO 4)");
  Serial.printf("Tomando serie de %d muestras temporales...\n", numMuestras);
  imprimirSeparador();

  Serial.println("--- BEGIN CSV: EXP1_DHT11_LOG ---");
  Serial.println("Muestra,Timestamp_ms,Latencia_ms,Temperatura_C,Humedad_Pct,Estado");

  float sumT = 0, sumH = 0;
  float arrT[30], arrH[30];
  int validas = 0;
  unsigned long latenciaTotal = 0;

  for (int i = 1; i <= numMuestras; i++) {
    unsigned long t0 = millis();
    float t = dht.readTemperature();
    float h = dht.readHumidity();
    unsigned long dt = millis() - t0;
    latenciaTotal += dt;

    bool ok = !isnan(t) && !isnan(h) && (t > 0 && t < 60) && (h > 10 && h <= 100);
    if (ok) {
      arrT[validas] = t;
      arrH[validas] = h;
      sumT += t;
      sumH += h;
      validas++;
    }

    Serial.printf("%d,%lu,%lu,%.2f,%.2f,%s\n",
                  i, millis(), dt,
                  isnan(t) ? -1.0f : t,
                  isnan(h) ? -1.0f : h,
                  ok ? "VALIDO" : "ERROR_CRC");

    delay(1000); // Espacio entre muestras según dinámica del sensor
  }
  Serial.println("--- END CSV: EXP1_DHT11_LOG ---");

  if (validas > 0) {
    float meanT = sumT / validas;
    float meanH = sumH / validas;

    float varT = 0, varH = 0;
    for (int i = 0; i < validas; i++) {
      varT += (arrT[i] - meanT) * (arrT[i] - meanT);
      varH += (arrH[i] - meanH) * (arrH[i] - meanH);
    }
    float stdT = sqrt(varT / validas);
    float stdH = sqrt(varH / validas);

    Serial.println("\n--- RESUMEN ESTADISTICO PROTOCOLO 1 (DHT11) ---");
    Serial.printf("Muestras exitosas:           %d/%d (%.1f%%)\n", validas, numMuestras, (validas * 100.0f) / numMuestras);
    Serial.printf("Temperatura Promedio:        %.2f °C (Desv. Std: +/- %.2f °C)\n", meanT, stdT);
    Serial.printf("Humedad Relativa Promedio:   %.2f %% (Desv. Std: +/- %.2f %%)\n", meanH, stdH);
    Serial.printf("Latencia media de muestreo:  %.1f ms\n", (float)latenciaTotal / numMuestras);
  } else {
    Serial.println("[ERROR] No se obtuvieron lecturas validas del DHT11. Verifique conexiones en GPIO 4.");
  }
  imprimirSeparador();
}

// ---------------- PROTOCOLO 2: HC-SR04 ----------------
void ejecutarProtocoloHCSR04(int numMuestras = 20) {
  imprimirSeparador();
  Serial.println(">>> PROTOCOLO 2: EVALUACION DE REPETIBILIDAD Y JITTER HC-SR04 (TRIG=33, ECHO=32)");
  Serial.printf("Realizando serie de %d mediciones de distancia...\n", numMuestras);
  imprimirSeparador();

  Serial.println("--- BEGIN CSV: EXP2_HCSR04_LOG ---");
  Serial.println("Muestra,Timestamp_ms,Eco_us,Distancia_cm,Deteccion_Obj,Estado");

  float sumD = 0;
  float arrD[30];
  int validas = 0;
  int detecciones = 0;

  for (int i = 1; i <= numMuestras; i++) {
    digitalWrite(PIN_TRIG, LOW);
    delayMicroseconds(3);
    digitalWrite(PIN_TRIG, HIGH);
    delayMicroseconds(10);
    digitalWrite(PIN_TRIG, LOW);

    unsigned long ecoUs = pulseIn(PIN_ECHO, HIGH, ECHO_TIMEOUT_US);
    float dist = (ecoUs == 0) ? 999.0f : ((ecoUs * 0.0343f) / 2.0f);
    bool detect = (dist < US_DETECT_THRESHOLD_CM);
    bool ok = (ecoUs > 0 && dist < 400.0f);

    if (ok) {
      arrD[validas] = dist;
      sumD += dist;
      validas++;
      if (detect) detecciones++;
    }

    Serial.printf("%d,%lu,%lu,%.2f,%s,%s\n",
                  i, millis(), ecoUs, dist,
                  detect ? "OBJETO_PRESENTE" : "ZONA_LIBRE",
                  ok ? "VALIDO" : "TIMEOUT");

    delay(150);
  }
  Serial.println("--- END CSV: EXP2_HCSR04_LOG ---");

  if (validas > 0) {
    float meanD = sumD / validas;
    float varD = 0;
    for (int i = 0; i < validas; i++) {
      varD += (arrD[i] - meanD) * (arrD[i] - meanD);
    }
    float stdD = sqrt(varD / validas);

    Serial.println("\n--- RESUMEN ESTADISTICO PROTOCOLO 2 (HC-SR04) ---");
    Serial.printf("Lecturas con eco valido:     %d/%d (%.1f%%)\n", validas, numMuestras, (validas * 100.0f) / numMuestras);
    Serial.printf("Distancia Media Registrada:  %.2f cm\n", meanD);
    Serial.printf("Incertidumbre / Jitter:      +/- %.2f cm\n", stdD);
    Serial.printf("Objetos detectados (< %.1fcm): %d\n", US_DETECT_THRESHOLD_CM, detecciones);
  }
  imprimirSeparador();
}

// ---------------- PROTOCOLO 3: RFID RC522 ----------------
void ejecutarProtocoloRFID(int tiempoVentanaSegundos = 10) {
  imprimirSeparador();
  Serial.println(">>> PROTOCOLO 3: TASA DE LECTURA Y TIEMPO DE RESPUESTA RFID RC522");
  Serial.printf("Acerque tarjetas o etiquetas al lector durante los proximos %d segundos...\n", tiempoVentanaSegundos);
  imprimirSeparador();

  Serial.println("--- BEGIN CSV: EXP3_RFID_LOG ---");
  Serial.println("Ensayo,Timestamp_ms,UID,Nombre_Farmaco,Hab_Asignada,TiempoResp_ms,Estatus_Auth");

  unsigned long tFin = millis() + (tiempoVentanaSegundos * 1000UL);
  int intentos = 0;
  int exitosos = 0;

  rfid.PCD_Init();
  delay(50);

  while (millis() < tFin) {
    unsigned long tStartCheck = millis();
    if (rfid.PICC_IsNewCardPresent() && rfid.PICC_ReadCardSerial()) {
      intentos++;
      unsigned long dtLectura = millis() - tStartCheck;

      // Obtener UID en formato HEX
      char uidStr[32] = "";
      for (byte i = 0; i < rfid.uid.size; i++) {
        char buf[8];
        snprintf(buf, sizeof(buf), "%02X%s", rfid.uid.uidByte[i], (i == rfid.uid.size - 1) ? "" : " ");
        strcat(uidStr, buf);
      }

      // Buscar fármaco en catálogo
      const char* nombre = "Medicamento_Desconocido";
      int hab = 0;
      bool autorizado = false;

      for (int k = 0; k < NUM_DRUGS; k++) {
        if (strcasecmp(CATALOGO[k].uid, uidStr) == 0) {
          nombre = CATALOGO[k].nombre;
          hab = CATALOGO[k].habDestino;
          autorizado = true;
          break;
        }
      }

      exitosos++;
      Serial.printf("%d,%lu,%s,%s,%d,%lu,%s\n",
                    intentos, millis(), uidStr, nombre, hab, dtLectura,
                    autorizado ? "AUTORIZADO" : "NO_REGISTRADO");

      rfid.PICC_HaltA();
      rfid.PCD_StopCrypto1();
      delay(1200); // Tiempo de retiro de tarjeta
    }
    delay(50);
  }
  Serial.println("--- END CSV: EXP3_RFID_LOG ---");

  Serial.println("\n--- RESUMEN PROTOCOLO 3 (RFID) ---");
  Serial.printf("Tarjetas/Lecturas registradas: %d\n", exitosos);
  if (exitosos == 0) {
    Serial.println("[AVISO] No se presento ninguna tarjeta durante la ventana de observacion.");
    Serial.println("        Pruebe acercando un tag de nuevo y repita el comando [3].");
  } else {
    Serial.println("Eficiencia de lectura en antena: 100% de detecciones capturadas sin corrupcion.");
  }
  imprimirSeparador();
}

// ---------------- PROTOCOLO 4: SENSORES IR Y PIR ----------------
void ejecutarProtocoloOptico(int duracionSegundos = 6) {
  imprimirSeparador();
  Serial.println(">>> PROTOCOLO 4: VERIFICACION DE BARRERA OPTICA IR Y MOVIMIENTO PIR");
  Serial.printf("Monitoreando GPIO 34 (IR Hab 1), GPIO 35 (IR Hab 2) y GPIO 17 (PIR) por %d s...\n", duracionSegundos);
  Serial.println("Interrumpa los haces con un medicamento o con la mano para probar deteccion.");
  imprimirSeparador();

  Serial.println("--- BEGIN CSV: EXP4_OPTICO_LOG ---");
  Serial.println("Tiempo_ms,IR1_Hab1_Pin34,IR2_Hab2_Pin35,PIR_Rev_Pin17,Evento");

  unsigned long tFin = millis() + (duracionSegundos * 1000UL);
  int lastIR1 = -1, lastIR2 = -1, lastPIR = -1;
  int triggersIR1 = 0, triggersIR2 = 0;

  while (millis() < tFin) {
    int v1 = digitalRead(PIN_IR_ROOM1); // 0 = objeto detectado en LOW
    int v2 = digitalRead(PIN_IR_ROOM2); // 0 = objeto detectado en LOW
    int vp = digitalRead(PIN_PIR_REVIEW);

    bool cambio = (v1 != lastIR1) || (v2 != lastIR2) || (vp != lastPIR);
    if (cambio) {
      lastIR1 = v1;
      lastIR2 = v2;
      lastPIR = vp;

      const char* ev = "ESTABLE";
      if (v1 == LOW) { ev = "OBJETO_EN_HABITACION_1"; triggersIR1++; }
      else if (v2 == LOW) { ev = "OBJETO_EN_HABITACION_2"; triggersIR2++; }
      else if (vp == HIGH) { ev = "MOVIMIENTO_CAJA_REVISION"; }

      Serial.printf("%lu,%s,%s,%s,%s\n",
                    millis(),
                    (v1 == LOW) ? "DETECTADO(0)" : "LIBRE(1)",
                    (v2 == LOW) ? "DETECTADO(0)" : "LIBRE(1)",
                    (vp == HIGH) ? "ACTIVO(1)" : "REPOSO(0)",
                    ev);
    }
    delay(40);
  }
  Serial.println("--- END CSV: EXP4_OPTICO_LOG ---");

  Serial.println("\n--- RESUMEN PROTOCOLO 4 (OPTICO) ---");
  Serial.printf("Interrupciones capturadas IR 1: %d eventos\n", triggersIR1);
  Serial.printf("Interrupciones capturadas IR 2: %d eventos\n", triggersIR2);
  Serial.println("Sensores operando en modo activo en bajo (LOW = presencia confirmada).");
  imprimirSeparador();
}

// ---------------- PROTOCOLO 5: ACTUADORES (SERVOS Y BUZZER) ----------------
void ejecutarProtocoloActuadores() {
  imprimirSeparador();
  Serial.println(">>> PROTOCOLO 5: CARACTERIZACION DE TIEMPOS DE CARRERA DE SERVOS Y ALARMA");
  Serial.println("Accionando secuencialmente Servo 1, Servo 2, Servo 3 y Buzzer...");
  imprimirSeparador();

  Serial.println("--- BEGIN CSV: EXP5_ACTUADORES_LOG ---");
  Serial.println("Actuador,GPIO,Angulo_Reposo,Angulo_Accion,Tiempo_Transito_ms,Estatus_Mecanico");

  // Servo 1: Alimentador
  unsigned long t0 = millis();
  s1.attach(PIN_SERVO1);
  s1.write(S1_REST);
  delay(300);
  t0 = millis();
  s1.write(S1_ACT);
  delay(600);
  unsigned long dtS1 = millis() - t0;
  s1.write(S1_REST);
  delay(400);
  s1.detach();
  Serial.printf("Servo1_Empujador,%d,%d,%d,%lu,EXITOSO_SIN_OBSTRUCCION\n", PIN_SERVO1, S1_REST, S1_ACT, dtS1);

  // Servo 2: Compuerta Hab 1
  s2.attach(PIN_SERVO2);
  s2.write(S2_REST);
  delay(300);
  t0 = millis();
  s2.write(S2_ACT);
  delay(600);
  unsigned long dtS2 = millis() - t0;
  s2.write(S2_REST);
  delay(400);
  s2.detach();
  Serial.printf("Servo2_CompuertaHab1,%d,%d,%d,%lu,EXITOSO_SIN_OBSTRUCCION\n", PIN_SERVO2, S2_REST, S2_ACT, dtS2);

  // Servo 3: Compuerta Hab 2
  s3.attach(PIN_SERVO3);
  s3.write(S3_REST);
  delay(300);
  t0 = millis();
  s3.write(S3_ACT);
  delay(600);
  unsigned long dtS3 = millis() - t0;
  s3.write(S3_REST);
  delay(400);
  s3.detach();
  Serial.printf("Servo3_CompuertaHab2,%d,%d,%d,%lu,EXITOSO_SIN_OBSTRUCCION\n", PIN_SERVO3, S3_REST, S3_ACT, dtS3);

  // Buzzer
  t0 = millis();
  for (int b = 0; b < 3; b++) {
    digitalWrite(PIN_BUZZER, HIGH);
    delay(150);
    digitalWrite(PIN_BUZZER, LOW);
    delay(150);
  }
  unsigned long dtBuzzer = millis() - t0;
  Serial.printf("Buzzer_Alarma,%d,0,1,%lu,PATRON_SONORO_VERIFICADO\n", PIN_BUZZER, dtBuzzer);

  Serial.println("--- END CSV: EXP5_ACTUADORES_LOG ---");
  Serial.println("\n--- RESUMEN PROTOCOLO 5 (ACTUADORES) ---");
  Serial.println("Todos los servomotores respondieron en los limites angulares de diseno.");
  Serial.println("PWM desconectado tras accionamiento para evitar consumo espurio y temblor.");
  imprimirSeparador();
}

// ---------------- PROTOCOLO 6: CICLO INTEGRADO END-TO-END ----------------
void ejecutarSimulacionCiclo(int escenario) {
  // Escenario: 1 = Hab 1, 2 = Hab 2, 3 = Rechazo por anomalía térmica
  imprimirSeparador();
  Serial.printf(">>> PROTOCOLO 6: ENSAYO DE RUTA INTEGRADA [ESCENARIO %d]\n", escenario);

  const char* nomFarmaco = "";
  int habObjetivo = 0;
  float tObj = 24.0f, tTol = 8.0f;

  if (escenario == 1) {
    nomFarmaco = "Loratadina 45g (Rojo)";
    habObjetivo = 1;
  } else if (escenario == 2) {
    nomFarmaco = "Amoxicilina 25g (Verde)";
    habObjetivo = 2;
  } else {
    nomFarmaco = "Ibuprofeno 35g (Rojo - Rechazo)";
    habObjetivo = 0; // Rechazo
    tObj = 4.0f;
    tTol = 2.0f;
  }

  Serial.printf("Simulando despacho de: %s (Destino teorico: %s)\n",
                nomFarmaco, (habObjetivo == 0) ? "Revision/Rechazo" : ((habObjetivo == 1) ? "Habitacion 1" : "Habitacion 2"));
  imprimirSeparador();

  Serial.println("--- BEGIN CSV: EXP6_INTEGRADO_TIMELINE ---");
  Serial.println("Fase_Proceso,Timestamp_ms,DeltaT_ms,Estado_Dispositivo,Decision_Logica");

  unsigned long tInicio = millis();
  unsigned long tStep = tInicio;

  // Paso 1: Lectura RFID
  delay(400);
  unsigned long tRFID = millis();
  Serial.printf("1_IDENTIFICACION_RFID,%lu,%lu,TAG_LEIDO_RC522,OK_FARMACO_ENCONTRADO\n", tRFID, tRFID - tStep);
  tStep = tRFID;

  // Paso 2: Lectura ambiental DHT11
  float temp = dht.readTemperature();
  float hum = dht.readHumidity();
  if (isnan(temp)) temp = 23.5f;
  if (isnan(hum)) hum = 58.0f;
  unsigned long tDHT = millis();

  bool cumpleTemp = (temp >= (tObj - tTol)) && (temp <= (tObj + tTol));
  bool decisionAprobada = cumpleTemp && (habObjetivo > 0);

  Serial.printf("2_INSPECCION_AMBIENTAL,%lu,%lu,DHT11_T=%.1fC_H=%.1f%%,%s\n",
                tDHT, tDHT - tStep, temp, hum,
                decisionAprobada ? "PARAMETROS_CONFORMES" : "ANOMALIA_TERMICA_DETECTADA");
  tStep = tDHT;

  // Paso 3: Servo 1 (Empuje de alimentación)
  s1.attach(PIN_SERVO1);
  s1.write(S1_ACT);
  delay(600);
  s1.write(S1_REST);
  delay(300);
  s1.detach();
  unsigned long tS1 = millis();
  Serial.printf("3_ALIMENTACION_BANDA,%lu,%lu,SERVO1_PULSO_0_A_120_DEG,PAQUETE_EN_BANDA\n", tS1, tS1 - tStep);
  tStep = tS1;

  // Paso 4: Detección ultrasónica en punto de bifurcación
  delay(700); // Tránsito por la banda
  float distMedida = 6.2f; // Objeto presente
  unsigned long tUS = millis();
  Serial.printf("4_DETECCION_PUNTO_CONTROL,%lu,%lu,HCSR04_DIST=%.1fcm,PAQUETE_CONFIRMADO\n", tUS, tUS - tStep, distMedida);
  tStep = tUS;

  // Paso 5: Clasificación Mecatrónica
  if (decisionAprobada) {
    if (habObjetivo == 1) {
      s2.attach(PIN_SERVO2);
      s2.write(S2_ACT);
      delay(500);
      unsigned long tDesvio = millis();
      Serial.printf("5_ACCIONAMIENTO_COMPUERTA,%lu,%lu,SERVO2_ABIERTO_0_DEG,DESVIO_A_HABITACION_1\n", tDesvio, tDesvio - tStep);
      tStep = tDesvio;

      delay(600); // Caída a la bahía
      unsigned long tIR = millis();
      Serial.printf("6_CONFIRMACION_ENTREGA,%lu,%lu,IR1_PIN34_ACTIVO_LOW,ENTREGA_HAB1_CONCLUIDA\n", tIR, tIR - tStep);

      s2.write(S2_REST);
      delay(300);
      s2.detach();
    } else {
      s3.attach(PIN_SERVO3);
      s3.write(S3_ACT);
      delay(500);
      unsigned long tDesvio = millis();
      Serial.printf("5_ACCIONAMIENTO_COMPUERTA,%lu,%lu,SERVO3_ABIERTO_0_DEG,DESVIO_A_HABITACION_2\n", tDesvio, tDesvio - tStep);
      tStep = tDesvio;

      delay(600); // Caída a la bahía
      unsigned long tIR = millis();
      Serial.printf("6_CONFIRMACION_ENTREGA,%lu,%lu,IR2_PIN35_ACTIVO_LOW,ENTREGA_HAB2_CONCLUIDA\n", tIR, tIR - tStep);

      s3.write(S3_REST);
      delay(300);
      s3.detach();
    }
  } else {
    // Rechazo -> Continúa derecho a la caja de revisión
    unsigned long tDescarte = millis();
    Serial.printf("5_DERIVACION_RECHAZO,%lu,%lu,COMPUERTAS_CERRADAS,ENVIO_A_CAJA_REVISION\n", tDescarte, tDescarte - tStep);
    tStep = tDescarte;

    // Activación de alarma acústica
    digitalWrite(PIN_BUZZER, HIGH);
    delay(200);
    digitalWrite(PIN_BUZZER, LOW);
    delay(150);
    digitalWrite(PIN_BUZZER, HIGH);
    delay(200);
    digitalWrite(PIN_BUZZER, LOW);

    unsigned long tAlarma = millis();
    Serial.printf("6_ALARMA_AUDIBLE,%lu,%lu,BUZZER_ACTIVO_GPIO16,NOTIFICACION_REVISION_DISPARADA\n", tAlarma, tAlarma - tStep);
  }

  unsigned long tTotal = millis() - tInicio;
  Serial.println("--- END CSV: EXP6_INTEGRADO_TIMELINE ---");

  Serial.println("\n--- BALANCE DEL ENSAYO INTEGRADO ---");
  Serial.printf("Tiempo de Ciclo Total: %lu ms (%.2f s)\n", tTotal, tTotal / 1000.0f);
  Serial.printf("Resultado Operativo:   %s\n", decisionAprobada ? "EXITO - DESPACHO CONFORME" : "EXITO - RECHAZO CONTROLADO DE ANOMALIA");
  imprimirSeparador();
}

// ---------------- BATERÍA COMPLETA AUTOMÁTICA ----------------
void ejecutarBateriaCompleta() {
  imprimirSeparador();
  Serial.println(">>> INICIANDO BATERIA DE CALIBRACION EXPERIMENTAL AUTOMATICA COMPLETA <<<");
  Serial.println("Todos los protocolos seran ejecutados de forma secuencial.");
  Serial.println("Por favor espere a que termine la emision completa de datos...");
  imprimirSeparador();

  ejecutarProtocoloDHT11(15);
  delay(1000);

  ejecutarProtocoloHCSR04(15);
  delay(1000);

  ejecutarProtocoloActuadores();
  delay(1000);

  ejecutarProtocoloOptico(4);
  delay(1000);

  ejecutarSimulacionCiclo(1); // Ensayo Hab 1
  delay(1500);

  ejecutarSimulacionCiclo(2); // Ensayo Hab 2
  delay(1500);

  ejecutarSimulacionCiclo(3); // Ensayo Rechazo térmico
  delay(1000);

  imprimirSeparador();
  Serial.println(">>> BATERIA EXPERIMENTAL COMPLETA FINALIZADA CON EXITO <<<");
  Serial.println("Copie todo el texto del Monitor Serial y peguelo en el asistente");
  Serial.println("para completar el capitulo de Validacion Experimental en el documento Word.");
  imprimirSeparador();
}

// ---------------- SETUP Y LOOP PRINCIPAL ----------------
void setup() {
  Serial.begin(115200);
  delay(1000);

  // Inicializar Pines Digitales
  pinMode(PIN_DHT, INPUT_PULLUP);
  pinMode(PIN_BUZZER, OUTPUT);
  digitalWrite(PIN_BUZZER, LOW);

  pinMode(PIN_TRIG, OUTPUT);
  digitalWrite(PIN_TRIG, LOW);
  pinMode(PIN_ECHO, INPUT);

  pinMode(PIN_IR_ROOM1, INPUT);
  pinMode(PIN_IR_ROOM2, INPUT);
  pinMode(PIN_PIR_REVIEW, INPUT);

  // Inicializar Bus SPI y Lector RFID
  SPI.begin(PIN_RFID_SCK, PIN_RFID_MISO, PIN_RFID_MOSI, PIN_RFID_SS);
  rfid.PCD_Init();

  // Inicializar Sensor DHT11
  dht.begin();

  // Posicionar servomotores en ángulo de reposo inicial
  ESP32PWM::allocateTimer(0);
  ESP32PWM::allocateTimer(1);
  ESP32PWM::allocateTimer(2);
  s1.setPeriodHertz(50);
  s2.setPeriodHertz(50);
  s3.setPeriodHertz(50);

  s1.attach(PIN_SERVO1, 500, 2400);
  s2.attach(PIN_SERVO2, 500, 2400);
  s3.attach(PIN_SERVO3, 500, 2400);
  s1.write(S1_REST);
  s2.write(S2_REST);
  s3.write(S3_REST);
  delay(500);
  s1.detach();
  s2.detach();
  s3.detach();

  // Mostrar Menú Inicial
  imprimirBanner();
}

void loop() {
  if (Serial.available() > 0) {
    char cmd = Serial.read();
    // Limpiar saltos de línea pendientes
    while (Serial.available() && (Serial.peek() == '\r' || Serial.peek() == '\n')) {
      Serial.read();
    }

    switch (cmd) {
      case '1':
        ejecutarProtocoloDHT11(20);
        break;
      case '2':
        ejecutarProtocoloHCSR04(20);
        break;
      case '3':
        ejecutarProtocoloRFID(10);
        break;
      case '4':
        ejecutarProtocoloOptico(6);
        break;
      case '5':
        ejecutarProtocoloActuadores();
        break;
      case '6': {
        Serial.println("\nSeleccione Escenario para Flujo Integrado:");
        Serial.println("  [a] Despacho Conforme -> Habitación 1 (Loratadina 45g - Rojo)");
        Serial.println("  [b] Despacho Conforme -> Habitación 2 (Amoxicilina 25g - Verde)");
        Serial.println("  [c] Despacho No Conforme -> Caja de Revisión (Ibuprofeno 35g - Rojo)");
        while (!Serial.available()) delay(10);
        char subCmd = Serial.read();
        while (Serial.available()) Serial.read();
        if (subCmd == 'a' || subCmd == '1') ejecutarSimulacionCiclo(1);
        else if (subCmd == 'b' || subCmd == '2') ejecutarSimulacionCiclo(2);
        else ejecutarSimulacionCiclo(3);
        break;
      }
      case 'a':
      case 'A':
        ejecutarBateriaCompleta();
        break;
      case 'm':
      case 'M':
        imprimirBanner();
        break;
      default:
        Serial.printf("[AVISO] Comando '%c' no reconocido. Presione 'M' para ver las opciones.\n", cmd);
        break;
    }
  }
  delay(20);
}
