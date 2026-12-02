// ============================================================================
// MEDTRACK 360 - Prueba individual: LECTOR RFID RC522
// Pines SPI: SS/SDA=5, SCK=18, MOSI=23, MISO=19, RST=22 (Alimentar a 3.3V!)
// ============================================================================
// Aislamiento: SOLO inicializa el bus SPI y el lector RC522. No mueve servos,
// no acciona el buzzer ni toca ningún otro sensor de la maqueta.
// Imprime el UID en el formato exacto de MEDTRACK 360 ("A1 B2 C3 D4").
// ============================================================================

#include <Arduino.h>
#include <SPI.h>
#include <MFRC522.h>

static const int PIN_RFID_SS   = 5;
static const int PIN_RFID_SCK  = 18;
static const int PIN_RFID_MOSI = 23;
static const int PIN_RFID_MISO = 19;
static const int PIN_RFID_RST  = 22;

static MFRC522 rfid(PIN_RFID_SS, PIN_RFID_RST);

void setup() {
  Serial.begin(115200);
  delay(300);
  Serial.println("\n=== TEST INDIVIDUAL: LECTOR RFID RC522 ===");
  Serial.println("Pines: SS=5, SCK=18, MOSI=23, MISO=19, RST=22 (VCC = 3.3V)");
  Serial.println("Los demas componentes de la maqueta permanecen inactivos.");

  SPI.begin(PIN_RFID_SCK, PIN_RFID_MISO, PIN_RFID_MOSI, PIN_RFID_SS);
  rfid.PCD_Init();
  delay(50);

  byte v = rfid.PCD_ReadRegister(MFRC522::VersionReg);
  Serial.printf("[RC522] VersionReg = 0x%02X -> ", v);
  if (v == 0x00 || v == 0xFF) {
    Serial.println("ERROR: RC522 NO detectado. Revisa alimentacion 3.3V y cables SPI.");
  } else {
    Serial.println("OK! Acerca una tarjeta o llavero RFID...");
  }
}

void loop() {
  if (!rfid.PICC_IsNewCardPresent()) {
    delay(50);
    return;
  }
  if (!rfid.PICC_ReadCardSerial()) {
    return;
  }

  char uidStr[32] = "";
  char* p = uidStr;
  size_t left = sizeof(uidStr);
  for (byte i = 0; i < rfid.uid.size; i++) {
    int w = snprintf(p, left, i ? " %02X" : "%02X", rfid.uid.uidByte[i]);
    if (w < 0 || (size_t)w >= left) break;
    p += w;
    left -= w;
  }

  MFRC522::PICC_Type piccType = rfid.PICC_GetType(rfid.uid.sak);
  Serial.printf("[RFID LEIDO] UID: \"%s\" (%d bytes) | Tipo: %s\n",
                uidStr,
                rfid.uid.size,
                rfid.PICC_GetTypeName(piccType));

  rfid.PICC_HaltA();
  rfid.PCD_StopCrypto1();
  delay(300);
}
