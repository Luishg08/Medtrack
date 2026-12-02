// Component inventory shown in "COMPONENTES DEL SISTEMA" and selectable in 3D.

export type GroupId =
  | "estructura"
  | "banda"
  | "electronica"
  | "sensores"
  | "actuadores"
  | "cableado"
  | "interfaz"
  | "paquetes";

export const GROUPS: { id: GroupId; label: string }[] = [
  { id: "estructura", label: "Estructura" },
  { id: "banda", label: "Banda" },
  { id: "electronica", label: "Electrónica" },
  { id: "sensores", label: "Sensores" },
  { id: "actuadores", label: "Actuadores" },
  { id: "cableado", label: "Cableado" },
  { id: "interfaz", label: "Interfaz" },
  { id: "paquetes", label: "Paquetes" },
];

export interface ComponentInfo {
  id: string;
  name: string;
  group: GroupId;
  qty: number;
  description: string;
}

export const COMPONENTS: ComponentInfo[] = [
  {
    id: "esp32",
    name: "ESP32 DevKit",
    group: "electronica",
    qty: 1,
    description:
      "Microcontrolador con Wi-Fi integrado. Lee los sensores, consulta la ficha del medicamento, decide el destino y mueve los servos.",
  },
  {
    id: "protoboard",
    name: "Protoboard 830 puntos",
    group: "electronica",
    qty: 1,
    description:
      "Distribuye alimentación (3.3 V, 5 V externos y tierra común) y las señales entre módulos.",
  },
  {
    id: "leds",
    name: "LEDs indicadores",
    group: "electronica",
    qty: 3,
    description: "Indican estado: listo, en proceso y alerta de rechazo.",
  },
  {
    id: "resistencias",
    name: "Resistencias",
    group: "electronica",
    qty: 5,
    description:
      "Limitan la corriente de los LEDs y forman el divisor de voltaje del eco del HC-SR04.",
  },
  {
    id: "buzzer",
    name: "Buzzer",
    group: "electronica",
    qty: 1,
    description:
      "Emite un pitido corto de confirmación al detectar un medicamento en el RFID, y suena como alarma tras la cuenta regresiva de 4 segundos en paquetes enviados a revisión.",
  },
  {
    id: "fuente_servos",
    name: "Fuente externa 5 V (servos)",
    group: "electronica",
    qty: 1,
    description:
      "Alimenta los tres servomotores desde el riel de 5 V, con tierra común con el ESP32.",
  },
  {
    id: "fuente_motor",
    name: "Fuente externa motor DC",
    group: "electronica",
    qty: 1,
    description:
      "Portapilas con interruptor que alimenta solo al motor DC, de forma independiente.",
  },
  {
    id: "rc522",
    name: "Lector RFID RC522",
    group: "sensores",
    qty: 1,
    description:
      "Lee la tarjeta o el llavero en la estación de alimentación, antes de la banda, para identificar el medicamento.",
  },
  {
    id: "hcsr04",
    name: "Sensor ultrasónico HC-SR04",
    group: "sensores",
    qty: 1,
    description:
      "Detecta el paquete al final de la banda (< 8 cm): si es aprobado abre el servo de la habitación asignada; si es rechazado inicia la cuenta regresiva de 4 s para accionar el buzzer.",
  },
  {
    id: "dht11",
    name: "SENSOR DHT11",
    group: "sensores",
    qty: 1,
    description:
      "Mide temperatura (°C) y humedad relativa (%) del ambiente. La temperatura se compara con el rango de la ficha del medicamento. En la simulación muestra valores demostrativos.",
  },
  {
    id: "ir1",
    name: "SENSOR INFRARROJO HAB. 01",
    group: "sensores",
    qty: 1,
    description:
      "Sensor infrarrojo (GPIO 34) montado en la caja de recepción de la Habitación 01. Confirma la caída y entrega del medicamento.",
  },
  {
    id: "ir2",
    name: "SENSOR INFRARROJO HAB. 02",
    group: "sensores",
    qty: 1,
    description:
      "Sensor infrarrojo (GPIO 35) montado en la caja de recepción de la Habitación 02. Confirma la caída y entrega del medicamento.",
  },
  {
    id: "servo1",
    name: "Servo 1 · Alimentación",
    group: "actuadores",
    qty: 1,
    description:
      "Su brazo empuja el paquete desde la estación de identificación hacia la banda transportadora.",
  },
  {
    id: "servo2",
    name: "Servo 2 · Habitación 01",
    group: "actuadores",
    qty: 1,
    description:
      "Acciona la compuerta que desvía el paquete hacia la salida de la habitación 01, al final de la banda.",
  },
  {
    id: "servo3",
    name: "Servo 3 · Habitación 02",
    group: "actuadores",
    qty: 1,
    description:
      "Acciona la compuerta que desvía el paquete hacia la salida de la habitación 02, al final de la banda.",
  },
  {
    id: "motor",
    name: "Motor DC",
    group: "actuadores",
    qty: 1,
    description:
      "Acoplado al rodillo motriz. Siempre encendido, con alimentación propia: la banda no se detiene ni se controla.",
  },
  {
    id: "banda",
    name: "Banda transportadora",
    group: "banda",
    qty: 1,
    description:
      "Banda negra sobre dos rodillos. Funciona de forma continua; los sensores y servos actúan sin detenerla.",
  },
  {
    id: "estructura",
    name: "Estructura aluminio y acrílico",
    group: "estructura",
    qty: 1,
    description:
      "Perfiles de aluminio ranurado, placas de acrílico transparente y rampas de salida.",
  },
  {
    id: "salidas",
    name: "Salidas Habitación 01 / 02",
    group: "estructura",
    qty: 2,
    description: "Rampas y contenedores que representan las dos habitaciones de destino.",
  },
  {
    id: "revision",
    name: "Caja de revisión",
    group: "estructura",
    qty: 1,
    description:
      "Contenedor al final de la banda. Recibe los paquetes rechazados; al detectarlos el ultrasónico HC-SR04 inicia una cuenta regresiva de 4 s y acciona el buzzer.",
  },
  {
    id: "dupont",
    name: "Cables Dupont",
    group: "cableado",
    qty: 1,
    description:
      "Cables macho-macho y macho-hembra que conectan todos los módulos con la protoboard y el ESP32.",
  },
  {
    id: "pantalla",
    name: "Pantalla de trazabilidad",
    group: "interfaz",
    qty: 1,
    description:
      "Dispositivo que muestra en tiempo real el estado del proceso del medicamento: etapa, sensores IR, cuenta regresiva de revisión, temperatura, resultado y destino.",
  },
  {
    id: "terminal",
    name: "Terminal de pedidos",
    group: "interfaz",
    qty: 1,
    description:
      "Dispositivo para solicitar un medicamento. El pedido se atiende en el siguiente ciclo de la banda.",
  },
  {
    id: "paquetes",
    name: "Paquetes de medicamentos",
    group: "paquetes",
    qty: 4,
    description:
      "Los 4 medicamentos del sistema: Loratadina 45g (Rojo, D6 90 16 9E), Amoxicilina 25g (Verde, F7 9B 2E 00), Acetaminofen 15g (Morado, 06 D6 F0 06) e Ibuprofeno 35g (Rojo, FF 62 10 28).",
  },
  {
    id: "tarjeta",
    name: "Tarjeta RFID",
    group: "paquetes",
    qty: 2,
    description:
      "Identificador RFID de Loratadina 45g (Rojo · UID D6 90 16 9E) y Acetaminofen 15g (Morado · UID 06 D6 F0 06), destino Habitación 01.",
  },
  {
    id: "llavero",
    name: "Llavero RFID",
    group: "paquetes",
    qty: 2,
    description:
      "Identificador RFID de Amoxicilina 25g (Verde · UID F7 9B 2E 00) e Ibuprofeno 35g (Rojo · UID FF 62 10 28), destino Habitación 02.",
  },
];

export const componentById = (id: string) => COMPONENTS.find((c) => c.id === id);

export type IoGroup = "entradas" | "salidas";

export const IO_GROUPS: Record<
  IoGroup,
  { label: string; subtitle: string; color: string; ids: readonly string[] }
> = {
  entradas: {
    label: "Entradas",
    subtitle: "Sensores (RFID, HC-SR04, DHT11, IR Hab. 1/2) + Terminal de pedidos",
    color: "#14c990",
    ids: ["rc522", "hcsr04", "dht11", "ir1", "ir2", "terminal"],
  },
  salidas: {
    label: "Salidas",
    subtitle: "Servos 1–3, Motor DC, Pantalla de trazabilidad y Buzzer",
    color: "#f59e0b",
    ids: ["servo1", "servo2", "servo3", "motor", "pantalla", "buzzer"],
  },
};
