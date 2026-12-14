# Publicidad Simocell

Centro de campañas comerciales semanales de **Simocell Mobile Store × MIGNITE**.

- **Calendario** del mes con cada campaña y su estado: Solicitada, En revisión, Aprobada, Completada.
- **Solicitudes de varias semanas** a la vez, pensadas para las jornadas de grabación quincenales o mensuales. Al elegir una semana se ven las campañas que ya tiene.
- **Calculadora de inversión** en RD$ y US$ con tasa editable: duración, reparto entre productos y monto por anuncio.
- **Edición** de productos, precios y presupuesto, con historial de cambios.
- Cada solicitud llega por correo a `wearemignite@gmail.com` con el asunto "Solicitud de campaña Simo Cell".

## Estructura

| Archivo | Qué es |
|---|---|
| `index.html` | La página completa (GitHub Pages) |
| `assets/` | Logo oficial y favicon |
| `apps-script/Code.gs` | Backend en Google Apps Script: guarda en Google Sheets y envía los correos |

## Conectar el backend

1. En Apps Script: **Implementar → Nueva implementación → Aplicación web**. Ejecutar como: *Yo*. Quién tiene acceso: *Cualquier persona*.
2. Copia la URL que termina en `/exec` y pégala en `index.html`, en `const API_URL = ''`.
3. El código de acceso de la página está en `CONFIG.CODIGO` en `Code.gs`.

Sin `API_URL`, la página funciona en **modo demostración**: guarda en el navegador y no envía correos.
