# Keep Awake

Una web chiquita que mantiene tu Mac despierta mientras la pestaña esté abierta. Trae un helper opcional para que Microsoft Teams no te ponga en "Ausente".

**Usala acá → https://fede00729.github.io/keep-awake/**

## Cómo se usa

1. Abrí la página en Chrome, Edge o Safari (16.4 o más nuevo).
2. Tocá **Activar**.
3. Dejá la pestaña visible: en su propia ventana, aunque esté tapada por otras. Si la minimizás o cambiás de pestaña, el navegador suelta el lock. La página te avisa y lo vuelve a pedir sola cuando volvés.

Mientras está activa, la pantalla no se apaga, la Mac no se suspende y no se bloquea.

## ¿Y Teams?

**La página sola no alcanza para mantener Teams en verde.** Teams pasa a "Ausente" después de ~5 minutos sin teclado ni mouse. Lo mide con el contador de inactividad del sistema (`CGEventSourceSecondsSinceLastEventType`). Mantener la pantalla prendida no resetea ese contador, ni con Wake Lock ni con `caffeinate`. Una página web tampoco puede generar actividad de teclado o mouse en el sistema: el navegador no lo permite, y está bien que así sea.

Para eso está el helper local [`teams-green.sh`](teams-green.sh). Abrí Terminal y pegá:

```bash
curl -fsSL https://fede00729.github.io/keep-awake/teams-green.sh | bash
```

- La primera vez pide permiso de **Accesibilidad** para Terminal: Ajustes del Sistema → Privacidad y seguridad → Accesibilidad. Sin ese permiso macOS descarta la actividad simulada. El script te abre la pantalla correcta y arranca solo cuando lo activás.
- Si pasan 2 minutos sin que toques la Mac, mueve el puntero 1 px y lo devuelve. Si la estás usando, no hace nada.
- También evita la suspensión mientras corre, así que con el helper la página es opcional.
- `Ctrl+C` lo frena. Para cambiar el umbral: `IDLE_THRESHOLD=180 bash teams-green.sh`.

¿Preferís leerlo antes de correrlo? Bajalo, revisalo y corrélo con `bash teams-green.sh`.

> Revisá las políticas de tu empresa antes de usarlo.

## Compatibilidad

| | Chrome / Edge | Safari 16.4+ | Navegadores viejos |
|---|---|---|---|
| Mantener la pantalla prendida | ✅ Screen Wake Lock API | ✅ Screen Wake Lock API | ⚠️ Video mudo en loop (best effort) |
| Teams en verde | ❌ Necesita el helper | ❌ Necesita el helper | ❌ Necesita el helper |

## Desarrollo local

Es HTML, CSS y JS puro, sin build. La Wake Lock API pide un contexto seguro, y `localhost` cuenta como tal:

```bash
python3 -m http.server 8765
# o: npx serve -l 8765
```

Abrí http://localhost:8765. Para forzar el fallback de video: http://localhost:8765/?fallback

Para comprobar que macOS recibió el lock, en otra terminal:

```bash
pmset -g assertions | grep -i "wake lock"
# → NoDisplaySleepAssertion named: "Blink Wake Lock"   (Chrome/Edge)
```

## Deploy en GitHub Pages

El repo trae [`.github/workflows/pages.yml`](.github/workflows/pages.yml), que publica la raíz del repo en cada push a `main`.

1. Hacé fork o push de este repo a tu cuenta.
2. En **Settings → Pages → Build and deployment**, elegí **Source: GitHub Actions**.
3. Hacé push a `main`. La URL queda en `https://<tu-usuario>.github.io/<repo>/`.

Si lo forkeás, actualizá la URL del comando `curl` en este README y en el encabezado de `teams-green.sh`. La página arma el comando sola a partir de su propia URL.

## Archivos

```
index.html          página
styles.css          estilos (modo claro/oscuro automático + botón)
app.js              Wake Lock, fallback de video, estado y avisos
assets/blank.mp4    video negro de 1 KB para el fallback
teams-green.sh      helper local opcional para Teams
```
