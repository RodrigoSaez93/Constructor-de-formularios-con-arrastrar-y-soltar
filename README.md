# Forma · Constructor visual de formularios

Un constructor de formularios en el navegador con paleta de campos arrastrables, lienzo reordenable, panel de propiedades, lógica condicional encadenada, importación/exportación de esquemas JSON y una vista previa completamente funcional.

Está hecho con **React 19 + TypeScript + Vite**, sin backend: el esquema se guarda automáticamente en `localStorage`.

## Puesta en marcha

```bash
npm install
npm run dev
```

Abre la URL que indique Vite (por defecto `http://localhost:5173`).

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | Servidor de desarrollo |
| `npm run build` | Comprueba tipos y genera `dist/` |
| `npm run preview` | Sirve la compilación de producción |
| `npm test` | Pruebas unitarias de lógica, esquema y validaciones (Vitest) |
| `npm run test:e2e` | Pruebas de navegador con Playwright |

Para la primera ejecución de las pruebas E2E instala el navegador:

```bash
npx playwright install chromium
```

## Funcionalidades

### Paleta y lienzo

- Campos disponibles: **Texto**, **Número**, **Selección**, **Fecha** y **Archivo**.
- Se añaden **arrastrándolos** a la posición exacta del lienzo donde se sueltan, o **haciendo clic** (se insertan al final y quedan seleccionados).
- Las tarjetas existentes se reordenan arrastrando el asa o la propia tarjeta. Un indicador muestra el hueco de inserción y el lienzo se desplaza automáticamente al arrastrar cerca de los bordes.
- Cada tarjeta muestra un resumen: tipo, restricciones de validación, obligatoriedad y regla de visibilidad.
- Acciones por campo: subir, bajar, duplicar y eliminar. El título y la descripción del formulario son editables directamente en el lienzo.
- El esquema se autoguarda en el navegador 350 ms después de cada cambio.

### Panel de propiedades

- **Contenido**: etiqueta, texto de ayuda y placeholder (en texto, número y selección).
- **Validación**:
  - Obligatorio.
  - Texto: longitud mínima/máxima y formato (libre, correo, solo letras, solo números, URL o expresión regular personalizada).
  - Número: valor mínimo y máximo (admite decimales).
  - Selección: editor de opciones con añadir, renombrar y eliminar; los `id` de las opciones se conservan aunque se cambie su texto.
  - Fecha: fecha mínima y máxima.
  - Archivo: extensiones/MIME permitidos y tamaño máximo en MB.
- **Visibilidad condicional**: el campo se muestra solo si otro campo cumple una condición. El operador y el editor de valor se adaptan al tipo del campo origen.
- El panel avisa cuando un rango es incoherente (mínimo mayor que máximo) o cuando una expresión regular no es válida.

### Vista previa

- Renderiza el formulario real con los estilos finales, validación en vivo y barra de progreso.
- Los campos condicionales aparecen y desaparecen según las respuestas, respetando cadenas de dependencias.
- Los campos ocultos no se validan ni se incluyen en el resumen del envío.
- Validación al salir del campo y al enviar; si hay errores se muestra un resumen, se marcan los campos con `aria-invalid` y el foco va al primer campo inválido.
- Los archivos adjuntos se pueden seleccionar o soltar, y se validan formato y tamaño.
- Al enviar correctamente se muestra un resumen de los datos recibidos (envío simulado, sin backend).

### Importar y exportar JSON

- **Exportar** descarga `<titulo-del-formulario>.schema.json` con el esquema actual.
- **Importar** lee un archivo `.json` y sustituye el formulario si el esquema es válido. Si el JSON está mal formado o la estructura no es correcta, se muestra un error y el formulario actual no se modifica.
- La importación normaliza los datos: etiquetas vacías, `id` duplicados, opciones en forma de texto, operadores incompatibles con el tipo de origen, valores de condición obsoletos, etc.

## Esquema JSON

Ejemplo abreviado:

```json
{
  "version": 1,
  "id": "solicitud-de-proyecto",
  "title": "Solicitud de proyecto",
  "description": "Cuéntanos qué necesitas.",
  "fields": [
    {
      "id": "tipo",
      "type": "select",
      "label": "Tipo de solicitante",
      "helpText": "Elige una opción.",
      "placeholder": "Selecciona una opción",
      "required": true,
      "validation": {
        "options": [
          { "id": "persona-fisica", "label": "Persona física" },
          { "id": "empresa", "label": "Empresa" }
        ]
      },
      "visibility": {
        "enabled": false,
        "sourceId": null,
        "operator": "equals",
        "value": ""
      }
    },
    {
      "id": "cif",
      "type": "text",
      "label": "CIF",
      "helpText": "Solo se pide a empresas.",
      "placeholder": "Ej. B12345678",
      "required": true,
      "validation": { "format": "free", "maxLength": 20 },
      "visibility": {
        "enabled": true,
        "sourceId": "tipo",
        "operator": "equals",
        "value": "empresa"
      }
    }
  ],
  "updatedAt": "2026-01-01T10:00:00.000Z"
}
```

### Tipos de campo y validación

| `type` | Etiqueta en la interfaz | Claves de `validation` |
| --- | --- | --- |
| `text` | Texto | `format` (`free`, `email`, `letters`, `digits`, `url`, `custom`), `pattern`, `minLength`, `maxLength` |
| `number` | Número | `min`, `max` |
| `select` | Selección | `options`: `[{ "id": "...", "label": "..." }]` |
| `date` | Fecha | `minDate`, `maxDate` en formato `YYYY-MM-DD` |
| `file` | Archivo | `accept` (extensiones o MIME separados por comas; también `image/*`), `maxSizeMb` |

### Condiciones de visibilidad

```json
"visibility": {
  "enabled": true,
  "sourceId": "id-del-campo-origen",
  "operator": "equals",
  "value": "empresa"
}
```

| Operador | Significado | Tipos de origen admitidos |
| --- | --- | --- |
| `equals` | es igual a | texto, número, selección, fecha |
| `not_equals` | es distinto de | texto, número, selección, fecha |
| `contains` | contiene (sin distinguir mayúsculas) | texto |
| `gt` | es mayor que (numérico o cronológico) | número, fecha |
| `lt` | es menor que (numérico o cronológico) | número, fecha |
| `answered` | tiene respuesta | todos |
| `empty` | está vacío | todos |

Notas:

- En un campo `select`, `value` guarda el **`id` de la opción**, no su etiqueta. Así, renombrar una opción no rompe las condiciones que dependen de ella.
- Una condición activa sin valor (o con una opción que ya no existe) nunca se cumple: el campo permanece oculto hasta completarla.
- Si el campo origen está oculto, el campo dependiente también lo está, aunque su valor siguiera guardado.

## Lógica condicional sin bucles

La evaluación vive en `src/lib/logic.ts` y se apoya en tres capas:

1. **Evaluación memoizada con cortafuegos**: `computeVisibility(fields, values)` resuelve cada campo recursivamente. Si el campo origen no es visible, el dependiente tampoco se evalúa. Un conjunto `visiting` detecta cualquier ciclo y devuelve `false` para los campos implicados, de modo que la recursión siempre termina, incluso con esquemas manipulados a mano.
2. **Prevención en el editor**: `getAvailableSources()` solo ofrece como origen campos que no crearían un ciclo. Si `A → B → C`, al editar `A` no se ofrecen `B` ni `C`. `App` vuelve a comprobar `wouldCreateCycle()` antes de aceptar cualquier cambio.
3. **Saneado al importar**: `sanitizeConditions()` acepta las reglas en orden y desactiva (con un aviso visible) solo la regla que cerraría un ciclo, conservando el resto de la cadena. También desactiva autodependencias y referencias a campos inexistentes.

Además, al eliminar un campo se desactivan automáticamente las reglas de sus dependientes directos y se avisa de cuántas se han visto afectadas.

Ejemplo incluido por defecto: `Tipo de solicitante → Razón social → CIF` y `Tipo de solicitante → Presupuesto estimado → Fecha de inicio / Documento adjunto`.

## Accesibilidad

- **Reordenado solo con teclado**:
  - Enfoca una tarjeta y pulsa `Alt` + `↑` o `Alt` + `↓` para moverla una posición.
  - Los botones «Subir» y «Bajar» también funcionan con `Enter`/`Espacio`; en los extremos usan `aria-disabled` para no perder el foco.
  - El foco permanece en la tarjeta movida y un rol `status` oculto anuncia el movimiento («Nombre completo movido a la posición 2 de 7»).
- **Vista previa como diálogo modal**: `role="dialog"`, `aria-modal="true"`, fondo con `inert`, foco atrapado con `Tab`/`Shift+Tab`, cierre con `Escape` y devolución del foco al botón «Vista previa».
- **Formularios**: cada control tiene `<label>` asociado, `aria-required`, `aria-invalid` y `aria-describedby` cuando hay ayuda o error; los errores usan `role="alert"`.
- **Nombres accesibles**: los botones de la paleta y las tarjetas incluyen su texto visible en el nombre accesible (compatible con control por voz) más instrucciones ocultas para lectores de pantalla.
- **Estados visuales**: foco visible en todos los controles, interruptores con `role="switch"` y `aria-checked`, y soporte de `prefers-reduced-motion`.
- Se comprueba automáticamente con Axe (etiquetas WCAG 2.0/2.1 A y AA) en el editor y en la vista previa.

## Pruebas

- **46 pruebas unitarias** (Vitest): cadenas de visibilidad, ocultación en cascada, todos los operadores, ciclos de 2 y 3 nodos, autodependencias, prevención de ciclos, importación/exportación, saneado de esquemas y validaciones de los cinco tipos de campo.
- **16 pruebas E2E** (Playwright): arrastre desde la paleta y entre tarjetas, reordenado solo con teclado, panel de propiedades, edición de opciones, eliminación de orígenes, vista previa con cadenas y archivos, importación/exportación, rechazo de JSON inválido, estados vacíos, foco modal/accesibilidad con Axe y diseño responsive sin desbordamiento horizontal.

```bash
npm test
npm run test:e2e
```

## Estructura del proyecto

```text
src/
  App.tsx                 Estado del editor, autoguardado, importación/exportación
  main.tsx                Punto de entrada y fuentes
  styles.css              Sistema visual y estilos responsive
  types.ts                Tipos del esquema y de los campos
  fieldCatalog.ts         Metadatos, etiquetas y operadores por tipo
  components/
    Header.tsx            Cabecera con acciones
    Palette.tsx           Paleta de campos
    Canvas.tsx            Lienzo, título editable y arrastre/soltar
    FieldCard.tsx         Tarjeta de campo con acciones y teclado
    Inspector.tsx         Panel de propiedades por campo
    Preview.tsx           Vista previa modal con validación y envío
    BrandMark.tsx         Logotipo
    FieldTypeIcon.tsx     Iconos por tipo de campo
  lib/
    logic.ts              Visibilidad, condiciones y prevención de ciclos
    schema.ts             Semilla, creación, duplicado, importación y exportación
    validation.ts         Validaciones y resúmenes legibles
    *.test.ts             Pruebas unitarias
tests/
  e2e.spec.ts             Pruebas de navegador
```

## Decisiones y limitaciones

- No hay backend: el envío de la vista previa es simulado y el esquema solo vive en el navegador (y en los JSON que exportes).
- El arrastre usa la API nativa de Drag & Drop de HTML5 (escritorio). En pantallas táctiles se puede añadir con un toque en la paleta y reordenar con los botones de subir/bajar.
- Las condiciones son una regla por campo. Las cadenas se construyen encadenando reglas entre campos; no hay condiciones compuestas del tipo «Y/O» dentro de un mismo campo.
- Las expresiones regulares personalizadas se ejecutan en el navegador; una expresión mal formada se marca en el editor y se ignora al validar.
