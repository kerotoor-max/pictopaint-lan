# Política de Privacidad — Drawdle

**Última actualización:** 29 de diciembre de 2026  
**Responsable:** tskt (`Drawdle`)

## Español

1. **Funcionamiento 100% local y sin cuentas:** Drawdle es un juego de fiesta diseñado para funcionar en red Wi-Fi local (LAN) o en un solo teléfono sin crear cuentas, sin anuncios, sin analítica y sin servidores propios.
2. **Datos que permanecen únicamente en tu dispositivo:**
   - Tu nombre de jugador y lista de jugadores locales.
   - Tus palabras personalizadas, categorías creadas, preferencias de sonido/vibración y packs activos.
   - Los dibujos del *Museo de la Partida* (solo se comparten cuando tú pulsas *Guardar/Compartir*).
   - En la red local LAN, los datos de partida viajan directamente entre los teléfonos conectados en el mismo Wi-Fi y se descartan al cerrar la sala.
3. **Permisos de Android utilizados:**
   - `INTERNET`, `ACCESS_WIFI_STATE`, `ACCESS_NETWORK_STATE`: necesarios para encender el servidor HTTP/WebSocket local en tu teléfono y mostrar la IP/QR a los invitados.
   - `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_DATA_SYNC`, `POST_NOTIFICATIONS`: mantienen el servidor LAN encendido con una notificación visible mientras dura la partida.
   - `REQUEST_INSTALL_PACKAGES` *(solo en la edición sideload de GitHub; NO incluido en la edición de Google Play)*: únicamente para instalar actualizaciones descargadas cuando tú lo solicitas.
4. **Funciones opcionales con conexión a internet (solo bajo tu acción explícita):**
   - **Salas Online Privadas *(opcional)*:** Si eliges crear o unirte a una sala privada en línea, la partida se enruta temporalmente en memoria a través de `wss://drawdle.tskt.online` (Cloudflare Workers + Durable Objects) con cifrado en tránsito TLS/WSS. Los trazos, mensajes de chat rápido, códigos de sala y palabras secretas no se guardan de forma permanente y se eliminan automáticamente al quedar la sala inactiva.
   - **Generador de categorías con IA (BYOK · Google Gemini directo):** Si decides conectar tu propia API Key gratuita de Google AI Studio, la clave se guarda 100% en local en tu dispositivo y la app consulta directamente `generativelanguage.googleapis.com` (`v1beta`) sin servidores intermedios. Si adjuntas una foto o PDF opcional (máx. 15 MB), se envía únicamente en esa solicitud directa a tu cuenta de Gemini para extraer vocabulario dibujable. Drawdle no recibe ni almacena tus claves ni archivos.
   - **Buscador de actualizaciones *(solo edición sideload)*:** Solo consulta `api.github.com` cuando pulsas *Buscar actualización*.
5. **Privacidad infantil:** Drawdle no recopila información personal de menores ni de adultos.
6. **Contacto:** Para consultas sobre privacidad, abre un issue en el repositorio oficial `kerotoor-max/pictopaint-lan`.

---

## English

Drawdle runs 100% locally over Wi-Fi LAN or single-device pass-and-play with **zero accounts, zero ads, and zero analytics**. Player names, local rosters, custom words, sound/vibration preferences, and optional BYOK Google Gemini API keys are stored strictly on your device. Optional network connections occur only when explicitly triggered by the user: (a) **Online Private Rooms** use ephemeral, in-memory WebSocket relay routing on `wss://drawdle.tskt.online` (Cloudflare Workers + Durable Objects), encrypted in transit and automatically cleared after inactivity with zero permanent storage; (b) **BYOK Google Gemini AI** calls `generativelanguage.googleapis.com` (`v1beta`) directly from the device using the user's own API key (including optional user-selected photo/PDF attachments up to 15 MB, with zero developer servers); and (c) update checks on the GitHub sideload flavor only (`REQUEST_INSTALL_PACKAGES` is completely excluded from the Google Play flavor).
