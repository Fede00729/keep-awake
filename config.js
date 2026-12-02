// Configuración de la integración con Microsoft Teams (ver README → "Configurar Teams").
// Con clientId vacío la página funciona igual, pero la sección de Teams muestra que falta configurarla.
window.KEEP_AWAKE_CONFIG = {
  // Application (client) ID de la app registrada en Microsoft Entra.
  clientId: '',
  // 'organizations' si la app es multi-tenant; el Directory (tenant) ID si es de una sola organización.
  tenant: 'organizations',
};
