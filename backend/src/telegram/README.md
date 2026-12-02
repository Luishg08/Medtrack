# Módulo Telegram (MEDTRACK 360)

## Crear el bot
1. En Telegram abre **@BotFather** → `/newbot` → nombre y usuario (termina en `bot`).
2. Copia el token que te da.
3. En `backend/.env`:
   ```
   TELEGRAM_BOT_TOKEN=123456:ABC...
   ```
   Si queda vacío, el módulo se desactiva con un aviso en el log y el resto del backend funciona.
4. Reinicia el backend. Abre el bot y escribe `/login admin admin123`.

El bot usa *long polling* (no necesita IP pública). Los comandos se registran solos (`setMyCommands`).

## Comandos
| Rol | Comando | Descripción |
|---|---|---|
| todos | `/login usuario contraseña` | Vincula el chat (borra el mensaje con la contraseña si puede) |
| auth | `/logout` | Desvincula |
| auth | `/medicamentos [1\|2]` | Lista con disponibles |
| auth | `/pedir <id\|nombre> <cantidad>` | Pide con botón de confirmación |
| auth | `/mispedidos` | Mis solicitudes |
| auth | `/estado [1\|2]` | Medicamentos y solicitudes por habitación |
| ADMIN | `/sistema` | Estado general |
| ADMIN | `/pausar` · `/reanudar` | Interruptor maestro `systemEnabled` |
| ADMIN | `/telegram_off` · `/telegram_on` | `telegramEnabled` (enfermería queda bloqueada si off) |
| ADMIN | `/puerto [COM4\|SIM\|off]` | Ver/cambiar puerto serial |

## Notificaciones
- Solicitante: pedido `IN_TRANSIT`, `DELIVERED`, `REVIEW` (con motivo).
- Admins: inspección en `REVIEW`, stock bajo, desconexión/reconexión del dispositivo, cambio de integración.

## Acoplamiento
`deps.ts` resuelve los servicios del agente 4 (`MedicationsService`, `RequestsService`, `AuthService`, `SettingsService`, `LiveStateService`, `SerialService`, `PrismaService`); ajustar rutas allí si difieren. Escucha eventos `request.updated`, `inspection.created`, `stock.low`, `device.connection`, `settings.changed`.

## Tests
`npm.cmd test -- telegram`
