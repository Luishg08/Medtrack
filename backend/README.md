# MEDTRACK 360 — Backend (NestJS + Prisma + PostgreSQL)

API REST (`/api`), SSE (`/api/stream`), ingesta IoT (Serial / Simulador `SIM` / Wi-Fi HTTP) y automatizaciones de despacho.

## Requisitos
- Node.js 18+
- PostgreSQL local (base de datos `medtrack360`)

## Configuración inicial de base de datos (`db:setup`)
1. Abre `backend/.env` y reemplaza `CAMBIAR_PASSWORD` en `DATABASE_URL` por la contraseña real de tu usuario `postgres`:
   ```env
   DATABASE_URL=postgresql://postgres:TU_PASSWORD@localhost:5432/medtrack360?schema=public
   ```
2. Ejecuta la configuración automática (crea la BD si no existe, aplica el esquema Prisma, genera el cliente y carga los datos semilla):
   ```powershell
   cd backend
   npm.cmd run db:setup
   ```

## Ejecución
```powershell
npm.cmd run start:dev   # desarrollo en puerto 3001
npm.cmd run build       # compilar (nest build)
npm.cmd test            # pruebas unitarias Jest
```

## Variables de entorno (`.env`)
- `DATABASE_URL`: cadena de conexión PostgreSQL.
- `PORT`: puerto HTTP (default `3001`).
- `SERIAL_PORT`: puerto serial (ej. `COM3`) o `SIM` para el simulador software.
- `SERIAL_BAUD`: baudios (default `115200`).
- `SESSION_SECRET`: secreto HMAC para firmar la cookie `mt_sid`.
- `DEVICE_API_KEY`: clave en header `x-device-key` para `POST /api/iot/events`.
- `TELEGRAM_BOT_TOKEN`: token del bot (opcional; vacío desactiva el bot sin afectar el resto).
- `CORS_ORIGINS`: orígenes permitidos separados por coma (ej. `http://localhost:8080,http://localhost:5173`).

## Usuarios semilla
- `admin` / `admin123` (`ADMIN`)
- `enfermera1` / `enfermera123` (`NURSE`)
- `enfermera2` / `enfermera123` (`NURSE`)
