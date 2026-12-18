# simiudea.com

Sitio web del Semillero de Investigación en Medicina Interna (SIMI), Facultad de Medicina, Universidad de Antioquia.

- `/` — inicio del SIMI
- `/ckm/` — I Simposio Cardiorrenometabólico
- `/ckm/certificados/` — descarga y verificación de certificados

Sitio estático publicado con GitHub Pages en el dominio simiudea.com (archivo `CNAME`).

## Librerías propias (`/vendor`)

`vendor/supabase-2.120.1.js` es una copia fija de `@supabase/supabase-js` (licencia MIT en `vendor/supabase-LICENSE.txt`). Se sirve desde el propio sitio en vez de un CDN con versión flotante, para que un cambio externo no pueda ejecutar código con las sesiones del espacio de miembros. Para actualizarla: bajar la versión nueva con `npm pack @supabase/supabase-js@<versión>`, copiar `dist/umd/supabase.js` con el número de versión en el nombre y cambiar la ruta en `miembros/index.html` y en `editor.js` (`CDN`).
