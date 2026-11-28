# Campos móviles y ampliación al enfocar — 28/11/2026

Muchos controles heredaban los 12 px de sus etiquetas; algunos controles compactos imponían 13–14 px. Aunque el importe principal ya es grande, otros campos (fijos, presupuestos, objetivos, cuentas, reparto, etc.) podían provocar la ampliación al enfocarlos en iOS.

`mobile-inputs.css`, cargado al final de estilos de Personal/Pareja, demo y calculadora, establece 16 px antes del foco para controles de texto, numéricos, fechas, select y textarea. Se aplica en pantallas hasta 820 px o dispositivos con puntero táctil. Excluye controles sin entrada de texto y conserva la tipografía grande de `#tx-amount`.

No modifica viewport, user-scalable, maximum-scale, gestos, foco automático, cifras, teclados, datos ni lógica de guardado. El teclado virtual puede reducir el área visible y el navegador puede desplazar el formulario para que se vea el campo: eso no equivale a cambiar la escala de la página. El zoom manual sigue disponible. No se fuerza visualViewport.scale por JavaScript.

Referencia de plataforma: la documentación oficial de Flutter describe el mínimo de 16 px en campos para evitar autozoom de Safari iOS: https://docs.flutter.dev/ui/accessibility/web-accessibility

CI Chromium y WebKit comprueba el tamaño calculado de los controles de Personal, formularios de fijos, ajustes, Pareja (configuración ficticia sin acceso remoto), demo y calculadora; el importe principal sigue >=32 px. Comprueba escala 1 al enfocar en emulación y que viewport no prohíbe el zoom manual, junto a ausencia de desbordamiento, guardado/recarga y actualización offline. Las capturas muestran el formulario enfocado. El script sobre Pages verifica el CSS realmente publicado. Esto no sustituye una prueba con teclado y Safari en un iPhone físico, no disponible en esta sesión.
