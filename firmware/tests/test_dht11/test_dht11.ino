#include <Arduino.h>
#include <DHT.h>

static const int PIN_DHT = 4;
static DHT dht(PIN_DHT, DHT11);
static unsigned long lastSample = 0;

void setup() {
  Serial.begin(115200);
  delay(500);

  Serial.println("\n=== TEST INDIVIDUAL: SENSOR DHT11 (GPIO 4) ===");
  Serial.println("Solo se inicializa GPIO 4. Esperando estabilizacion inicial (2 s)...");

  pinMode(PIN_DHT, INPUT_PULLUP);
  dht.begin();
  delay(2000); // Espera real tras inicializar el sensor
  lastSample = millis();
}

void loop() {
  if (millis() - lastSample < 2500UL) return;
  lastSample = millis();

  float h = dht.readHumidity();
  float t = dht.readTemperature();

  if (isnan(h) || isnan(t)) {
    Serial.println("[DHT11] ERROR: Sin respuesta en GPIO 4. Verifica VCC, GND y pin DATA.");
    return;
  }

  float hi = dht.computeHeatIndex(t, h, false);
  Serial.printf("[DHT11 - GPIO 4] Temperatura: %.1f C | Humedad: %.0f %% | Indice calor: %.1f C\n",
                t, h, hi);
}