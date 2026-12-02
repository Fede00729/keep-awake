# Keep Awake

Una web chiquita que mantiene tu Mac despierta mientras la pestaña esté abierta. Y, si conectás tu cuenta de Microsoft 365, mantiene Teams en "Disponible".

**Usala acá → https://fede00729.github.io/keep-awake/**

## Cómo se usa

1. Abrí la página en Chrome, Edge o Safari (16.4 o más nuevo).
2. Tocá **Activar**.
3. Dejá la pestaña visible: en su propia ventana, aunque esté tapada por otras. Si la minimizás o cambiás de pestaña, el navegador suelta el lock. La página te avisa y lo vuelve a pedir sola cuando volvés.

Mientras está activa, la pantalla no se apaga, la Mac no se suspende y no se bloquea.

## Teams en verde

Teams pasa a "Ausente" después de ~5 minutos sin teclado ni mouse. Una web no puede simular esa actividad, pero sí puede usar la **API oficial de presencia de Microsoft Graph**:

1. En la página, tocá **Conectar cuenta de Microsoft** e iniciá sesión con tu cuenta de trabajo o escuela.
2. Tocá **Activar**. La web abre su propia sesión de presencia en "Disponible" (`setPresence`) y la renueva cada 2 minutos.
3. Microsoft combina las sesiones con la precedencia **No molestar > Ocupado > Disponible > Ausente** ([doc](https://learn.microsoft.com/en-us/graph/cloud-communications-manage-presence-state)). Por eso "Disponible" le gana al "Ausente" por inactividad, y una reunión o No molestar siguen mostrándose bien.
4. Al tocar **Desactivar**, la web cierra su sesión (`clearPresence`) y Teams vuelve a su comportamiento normal. Si cerrás la pestaña, la sesión vence sola en 10 minutos.

Detalles:
- Funciona mientras la página esté abierta y la máquina despierta, aunque la pestaña quede en segundo plano. Sirve igual en Windows.
- Permiso que pide: `Presence.ReadWrite`, delegado y sin aprobación de admin. Igual, muchas empresas bloquean que los usuarios aprueben apps de terceros. En ese caso Microsoft muestra "Se necesita aprobación del administrador": pedíselo a IT o usá el helper local.
- No funciona con cuentas personales de Microsoft (Teams gratis): la API es solo para cuentas de trabajo o escuela.
- La sesión de login dura hasta 24 h (límite de Microsoft para apps de una sola página). Después la página pide conectar de nuevo.
- No hay servidor: el login es OAuth 2.0 con PKCE directo contra Microsoft, y la sesión queda en el `localStorage` de tu navegador.

### Alternativa: helper local (Mac)

Para cuentas personales o empresas que bloquean la app. [`teams-green.sh`](teams-green.sh) simula actividad real. Abrí Terminal y pegá:

```bash
curl -fsSL https://fede00729.github.io/keep-awake/teams-green.sh | bash
```

- La primera vez pide permiso de **Accesibilidad** para Terminal: Ajustes del Sistema → Privacidad y seguridad → Accesibilidad. Sin ese permiso macOS descarta la actividad simulada. El script te abre la pantalla correcta y arranca solo cuando lo activás.
- Si pasan 2 minutos sin que toques la Mac, mueve el puntero 1 px y lo devuelve. Si la estás usando, no hace nada.
- También evita la suspensión mientras corre.
- `Ctrl+C` lo frena. Para cambiar el umbral: `IDLE_THRESHOLD=180 bash teams-green.sh`.

> Revisá las políticas de tu empresa antes de usar cualquiera de las dos opciones.

## Compatibilidad

| | Chrome / Edge | Safari 16.4+ | Navegadores viejos |
|---|---|---|---|
| Mantener la pantalla prendida | ✅ Screen Wake Lock API | ✅ Screen Wake Lock API | ⚠️ Video mudo en loop (best effort) |
| Teams en verde (cuenta de trabajo) | ✅ API de presencia | ✅ API de presencia | ✅ API de presencia |
| Teams en verde (cuenta personal) | Helper local | Helper local | Helper local |

## Configurar Teams (una vez, quien hace el deploy)

La integración necesita una app registrada en Microsoft Entra. Es gratis y lleva unos 3 minutos:

1. Entrá a https://entra.microsoft.com → **Applications → App registrations → New registration**.
2. **Name:** `Keep Awake`.
3. **Supported account types:**
   - *Accounts in this organizational directory only*: solo tu empresa. Poné el **Directory (tenant) ID** en `tenant` de `config.js`.
   - *Accounts in any organizational directory (Multitenant)*: cualquier empresa. Dejá `tenant: 'organizations'`. Cada empresa puede bloquearla según sus políticas de consentimiento.
4. **Redirect URI:** plataforma **Single-page application (SPA)**, URL `https://fede00729.github.io/keep-awake/`. Después, en *Authentication*, agregá también `http://localhost:8765/` para probar en local.
5. **API permissions → Add a permission → Microsoft Graph → Delegated → `Presence.ReadWrite`**.
6. Copiá el **Application (client) ID** en `clientId` de [`config.js`](config.js) y hacé push.

Si tu cuenta de trabajo no tiene permiso para registrar apps, pedíselo a IT, o registrala desde un tenant propio (por ejemplo, el de una cuenta gratis de Azure) como multi-tenant.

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

Si lo forkeás, registrá tu propia app de Entra (sección anterior) con tu URL como redirect URI, y actualizá la URL del comando `curl` en este README y en el encabezado de `teams-green.sh`. La página arma el comando sola a partir de su propia URL.

## Archivos

```
index.html          página
styles.css          estilos (modo claro/oscuro automático + botón)
app.js              Wake Lock, fallback de video, estado y avisos
teams.js            login con Microsoft (PKCE) y presencia en Teams vía Graph
config.js           clientId / tenant de la app de Entra
assets/blank.mp4    video negro de 1 KB para el fallback
teams-green.sh      helper local opcional para Teams
```
