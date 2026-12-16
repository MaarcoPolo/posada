# Créditos y licencias 🎄

Todo lo que usa la app se sirve desde el propio servidor (sin CDNs) y tiene licencia libre.

## Tipografías
| Recurso | Autor | Licencia | Origen |
| --- | --- | --- | --- |
| Nunito | Vernon Adams, Cyreal, Jacques Le Bailly | SIL Open Font License 1.1 | paquete npm `@fontsource/nunito` |
| Mountains of Christmas | Tart Workshop | Apache License 2.0 | paquete npm `@fontsource/mountains-of-christmas` |

## Bibliotecas del navegador
| Recurso | Licencia | Origen |
| --- | --- | --- |
| canvas-confetti (Kiril Vatev) | ISC | paquete npm `canvas-confetti`, servido en `/vendor/confetti/` |
| Socket.IO client | MIT | servido por el propio servidor de Socket.IO |

## Sonidos y música
- **Todos los efectos se sintetizan en el navegador** con Web Audio API (`public/js/lib/sfx.js`): campanita, tic, cierre, redoble, golpe, fanfarria y pop. No hay archivos de audio.
- **Música de fondo**: melodías de dominio público, tocadas por el propio sintetizador como caja musical:
  - *Jingle Bells* — James Lord Pierpont, 1857 (dominio público).
  - *Noche de Paz* (*Stille Nacht*) — Franz Xaver Gruber y Joseph Mohr, 1818 (dominio público).
- Si se agregan archivos en `public/sounds/` para reemplazar algún efecto, deben ser **CC0** y registrarse aquí:

| Archivo | Autor | Licencia | Origen |
| --- | --- | --- | --- |
| _(ninguno por ahora)_ | | | |

## Imágenes
- Iconos del QR, avatares con gorrito, papel picado, guirnaldas y nieve: SVG/CSS hechos para este proyecto.
- Los emojis los dibuja la tipografía de emojis del sistema de cada dispositivo.
