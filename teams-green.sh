#!/bin/bash
# Keep Awake — helper local para mantener Microsoft Teams en "Disponible" en macOS.
#
# Por qué existe: Teams (app nueva) decide "Ausente" leyendo el tiempo de inactividad
# del sistema (CGEventSourceSecondsSinceLastEventType). Una página web no puede generar
# eventos de entrada del sistema operativo, así que esto tiene que correr local.
#
# Qué hace:
#   1. Evita que la Mac duerma o apague la pantalla (caffeinate) mientras corre.
#   2. Cada 30 s mira la inactividad; si pasó IDLE_THRESHOLD segundos sin teclado/mouse,
#      mueve el puntero 1 px y lo devuelve (imperceptible) y verifica que el contador volvió a 0.
#   3. Si estás usando la Mac, no hace nada.
#
# Uso:   curl -fsSL https://fede00729.github.io/keep-awake/teams-green.sh | bash
#   o:   bash teams-green.sh            (Ctrl+C para frenar)
# Opciones (variables de entorno): IDLE_THRESHOLD=120  CHECK_EVERY=30
#
# Requiere permiso de Accesibilidad para la app de terminal (Terminal, iTerm, etc.):
# sin ese permiso macOS descarta los eventos sintéticos y Teams igual pasa a Ausente.

set -u

IDLE_THRESHOLD="${IDLE_THRESHOLD:-120}"
CHECK_EVERY="${CHECK_EVERY:-30}"

if [ "$(uname)" != "Darwin" ]; then
  echo "Este helper es solo para macOS." >&2
  exit 1
fi

say() { printf '[%s] %s\n' "$(date +%H:%M:%S)" "$*"; }

ax_trusted() {
  [ "$(osascript -l JavaScript -e 'ObjC.import("ApplicationServices"); $.AXIsProcessTrusted()' </dev/null 2>/dev/null)" = "true" ]
}

# Mide la inactividad, mueve el puntero si corresponde y vuelve a medir.
# Imprime: "<idle_antes> <0|1 movió> <idle_después>"
tick() {
  osascript -l JavaScript - "$1" <<'JXA'
ObjC.import("CoreGraphics");
function run(argv) {
  var threshold = parseFloat(argv[0]);
  var idle = function () { return $.CGEventSourceSecondsSinceLastEventType(0, 0xFFFFFFFF); };
  var before = idle();
  if (before < threshold) return before.toFixed(0) + " 0 " + before.toFixed(0);
  var p = $.CGEventGetLocation($.CGEventCreate(null));
  var move = function (x, y) {
    $.CGEventPost($.kCGHIDEventTap, $.CGEventCreateMouseEvent(null, $.kCGEventMouseMoved, $.CGPointMake(x, y), 0));
  };
  move(p.x + 1, p.y);
  delay(0.05);
  move(p.x, p.y);
  delay(0.2);
  return before.toFixed(0) + " 1 " + idle().toFixed(1);
}
JXA
}

echo ""
echo "  Keep Awake · helper para Teams"
echo "  ──────────────────────────────"

if ! ax_trusted; then
  echo ""
  echo "  Falta un permiso (una sola vez):"
  echo "  Ajustes del Sistema → Privacidad y seguridad → Accesibilidad →"
  echo "  activá la app donde estás corriendo esto (Terminal, iTerm, …)."
  echo ""
  echo "  Te abro esa pantalla. Si la app no aparece en la lista, agregala con «+»."
  echo "  Me quedo esperando; arranco solo cuando el permiso esté activo."
  osascript -l JavaScript -e 'ObjC.import("ApplicationServices"); $.AXIsProcessTrustedWithOptions($({AXTrustedCheckOptionPrompt: true}))' </dev/null >/dev/null 2>&1
  open "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility" 2>/dev/null
  waited=0
  until ax_trusted; do
    sleep 2
    waited=$((waited + 2))
    if [ $((waited % 60)) -eq 0 ]; then
      say "Sigo esperando el permiso de Accesibilidad… (si ya lo diste, cerrá y reabrí la terminal)"
    fi
  done
  say "Permiso de Accesibilidad OK."
fi

caffeinate -dims -w $$ &
CAFF_PID=$!
trap 'echo ""; say "Listo, helper detenido. La Mac vuelve a su comportamiento normal."; kill $CAFF_PID 2>/dev/null; exit 0' INT TERM

say "Activo. La Mac no se suspende y Teams no debería pasar a Ausente."
say "Si no tocás la Mac por ${IDLE_THRESHOLD}s, muevo el puntero 1 px (Teams usa ~5 min)."
say "Dejá esta ventana abierta. Ctrl+C para frenar."

while :; do
  read -r before moved after <<<"$(tick "$IDLE_THRESHOLD")"
  if [ "${moved:-0}" = "1" ]; then
    if awk "BEGIN{exit !($after < 5)}"; then
      say "Inactivo ${before}s → actividad simulada, contador en ${after}s ✓"
    else
      say "⚠ Simulé actividad pero el contador sigue en ${after}s. ¿Se revocó el permiso de Accesibilidad?"
    fi
  fi
  sleep "$CHECK_EVERY" &
  wait $!
done
