import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFile } from 'node:fs/promises';

const SEED_ORDER = [
  'Nombre completo',
  'Tipo de solicitante',
  'Razón social',
  'CIF',
  'Presupuesto estimado (€)',
  'Fecha de inicio prevista',
  'Documento adjunto',
];

const cards = (page: Page) => page.locator('[data-field-card]');
const labels = (page: Page) => page.locator('.field-card__label').allTextContents();
const inspector = (page: Page) => page.locator('.inspector');
const announcement = (page: Page) => page.locator('.sr-only[role="status"]');
const cardByLabel = (page: Page, label: string) =>
  cards(page).filter({ has: page.locator('.field-card__label', { hasText: label }) });

async function freshEditor(page: Page) {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(cards(page)).toHaveCount(SEED_ORDER.length);
}

async function openPreview(page: Page) {
  await page.getByRole('button', { name: 'Vista previa' }).click();
  const preview = page.locator('.preview-overlay');
  await expect(preview).toBeVisible();
  return preview;
}

async function uploadJson(page: Page, content: unknown, name = 'esquema.json') {
  const text = typeof content === 'string' ? content : JSON.stringify(content, null, 2);
  await page.getByTestId('import-input').setInputFiles({
    name,
    mimeType: 'application/json',
    buffer: Buffer.from(text, 'utf8'),
  });
}

async function tabToFirstCard(page: Page) {
  for (let step = 0; step < 40; step += 1) {
    await page.keyboard.press('Tab');
    const onCard = await page.evaluate(() =>
      document.activeElement?.classList.contains('field-card__main'),
    );
    if (onCard) return;
  }
  throw new Error('No se pudo llegar al primer campo usando solo Tab');
}

const CUSTOM_SCHEMA = {
  version: 1,
  id: 'mini-encuesta',
  title: 'Mini encuesta',
  description: 'Una cadena importada desde JSON.',
  fields: [
    {
      id: 'a',
      type: 'text',
      label: '¿Cómo te llamas?',
      required: true,
      validation: { format: 'free' },
      visibility: { enabled: false, sourceId: null, operator: 'equals', value: '' },
    },
    {
      id: 'b',
      type: 'number',
      label: '¿Cuántos proyectos?',
      validation: { min: 1 },
      visibility: { enabled: true, sourceId: 'a', operator: 'answered', value: '' },
    },
    {
      id: 'c',
      type: 'text',
      label: 'Cuéntanos más',
      visibility: { enabled: true, sourceId: 'b', operator: 'gt', value: '10' },
    },
  ],
};

const CYCLIC_SCHEMA = {
  version: 1,
  title: 'Esquema con ciclo',
  description: '',
  fields: [
    {
      id: 'a',
      type: 'text',
      label: 'Campo A',
      visibility: { enabled: true, sourceId: 'b', operator: 'answered', value: '' },
    },
    {
      id: 'b',
      type: 'text',
      label: 'Campo B',
      visibility: { enabled: true, sourceId: 'a', operator: 'answered', value: '' },
    },
    {
      id: 'c',
      type: 'text',
      label: 'Campo C',
      visibility: { enabled: true, sourceId: 'b', operator: 'answered', value: '' },
    },
    { id: 'd', type: 'date', label: 'Campo D' },
  ],
};

test.beforeEach(async ({ page }) => {
  await freshEditor(page);
});

test.describe('Paleta, lienzo y persistencia', () => {
  test('añade campos con clic y con arrastre en la posición donde se sueltan', async ({ page }) => {
    // Clic: se añade al final y queda seleccionado.
    await page.getByTestId('palette-text').click();
    await expect(cards(page)).toHaveCount(8);
    expect(await labels(page)).toEqual([...SEED_ORDER, 'Campo de texto']);
    await expect(page.getByTestId('prop-label')).toHaveValue('Campo de texto');
    await expect(cards(page).last().locator('.field-card__main')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(announcement(page)).toHaveText(
      'Campo «Campo de texto» añadido en la posición 8 de 8.',
    );

    // Arrastrar desde la paleta a la primera posición.
    await page.getByTestId('palette-date').dragTo(cards(page).first(), {
      targetPosition: { x: 160, y: 8 },
    });
    await expect(cards(page)).toHaveCount(9);
    expect((await labels(page))[0]).toBe('Campo de fecha');
    await expect(page.getByTestId('prop-label')).toHaveValue('Campo de fecha');
    await expect(announcement(page)).toHaveText(
      'Campo «Campo de fecha» añadido en la posición 1 de 9.',
    );

    // Arrastrar una selección justo antes de la cuarta tarjeta (Razón social).
    const fourth = cards(page).nth(3);
    await page.getByTestId('palette-select').dragTo(fourth, {
      targetPosition: { x: 150, y: 10 },
    });
    await expect(cards(page)).toHaveCount(10);
    const current = await labels(page);
    expect(current.slice(0, 5)).toEqual([
      'Campo de fecha',
      'Nombre completo',
      'Tipo de solicitante',
      'Campo de selección',
      'Razón social',
    ]);

    // El autoguardado persiste al recargar.
    await expect(page.locator('.header-save')).toContainText('Guardado en este navegador', {
      timeout: 3000,
    });
    await page.reload();
    await expect(cards(page)).toHaveCount(10);
    expect((await labels(page))[3]).toBe('Campo de selección');
  });

  test('reordena las tarjetas existentes arrastrando el asa o la propia tarjeta', async ({
    page,
  }) => {
    // Primera tarjeta al final de la tercera.
    await cards(page).first().locator('.field-card__grip').dragTo(cards(page).nth(2), {
      targetPosition: { x: 160, y: 78 },
    });
    expect(await labels(page)).toEqual([
      'Tipo de solicitante',
      'Razón social',
      'Nombre completo',
      'CIF',
      'Presupuesto estimado (€)',
      'Fecha de inicio prevista',
      'Documento adjunto',
    ]);

    // Quinta tarjeta (Presupuesto) antes de la segunda (Razón social).
    await cards(page).nth(4).locator('.field-card__main').dragTo(cards(page).nth(1), {
      targetPosition: { x: 150, y: 10 },
    });
    expect(await labels(page)).toEqual([
      'Tipo de solicitante',
      'Presupuesto estimado (€)',
      'Razón social',
      'Nombre completo',
      'CIF',
      'Fecha de inicio prevista',
      'Documento adjunto',
    ]);
    await expect(cards(page)).toHaveCount(7);
  });
});

test.describe('Accesibilidad y reordenado con teclado', () => {
  test('reordena solo con teclado, conserva el foco y anuncia cada movimiento', async ({ page }) => {
    await tabToFirstCard(page);
    await expect(page.locator('.field-card__main:focus .field-card__label')).toHaveText(
      'Nombre completo',
    );

    // Alt + flecha abajo: primer campo pasa a la posición 2.
    await page.keyboard.press('Alt+ArrowDown');
    expect((await labels(page)).slice(0, 2)).toEqual(['Tipo de solicitante', 'Nombre completo']);
    await expect(page.locator('.field-card__main:focus .field-card__label')).toHaveText(
      'Nombre completo',
    );
    await expect(announcement(page)).toHaveText('«Nombre completo» movido a la posición 2 de 7.');

    // Alt + flecha arriba: vuelve a la primera posición.
    await page.keyboard.press('Alt+ArrowUp');
    expect((await labels(page)).slice(0, 2)).toEqual(['Nombre completo', 'Tipo de solicitante']);
    await expect(page.locator('.field-card__main:focus .field-card__label')).toHaveText(
      'Nombre completo',
    );
    await expect(announcement(page)).toHaveText('«Nombre completo» movido a la posición 1 de 7.');

    // En el borde superior no se mueve, pero se informa.
    await page.keyboard.press('Alt+ArrowUp');
    expect((await labels(page))[0]).toBe('Nombre completo');
    await expect(announcement(page)).toHaveText('«Nombre completo» ya está en la primera posición.');

    // Los botones de acción también funcionan con Enter y mantienen el foco.
    await page.keyboard.press('Tab'); // Subir (aria-disabled)
    await expect(page.getByRole('button', { name: 'Subir «Nombre completo»' })).toBeFocused();
    await page.keyboard.press('Enter');
    expect((await labels(page))[0]).toBe('Nombre completo');
    await page.keyboard.press('Tab'); // Bajar
    await expect(page.getByRole('button', { name: 'Bajar «Nombre completo»' })).toBeFocused();
    await page.keyboard.press('Enter');
    expect((await labels(page)).slice(0, 2)).toEqual(['Tipo de solicitante', 'Nombre completo']);
    await expect(page.getByRole('button', { name: 'Bajar «Nombre completo»' })).toBeFocused();
    await expect(announcement(page)).toHaveText('«Nombre completo» movido a la posición 2 de 7.');
  });

  test('la vista previa atrapa el foco, se cierra con Escape y lo devuelve al editor', async ({
    page,
  }) => {
    const previewButton = page.getByRole('button', { name: 'Vista previa' });
    await previewButton.click();

    const preview = page.locator('.preview-overlay');
    await expect(preview).toHaveAttribute('role', 'dialog');
    await expect(preview).toHaveAttribute('aria-modal', 'true');
    await expect(page.locator('.app-shell')).toHaveAttribute('inert', '');
    await expect(page.getByTestId('close-preview')).toBeFocused();
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('hidden');

    // Shift+Tab desde el primer elemento lleva al último; Tab vuelve al primero.
    await page.keyboard.press('Shift+Tab');
    await expect(preview.getByRole('button', { name: 'Enviar formulario' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByTestId('close-preview')).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(preview).toHaveCount(0);
    await expect(page.locator('.app-shell')).not.toHaveAttribute('inert', '');
    await expect(previewButton).toBeFocused();
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('');
  });

  test('no tiene violaciones automáticas de accesibilidad WCAG A/AA en editor ni vista previa', async ({
    page,
  }) => {
    const wcagTags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
    const editorScan = await new AxeBuilder({ page }).withTags(wcagTags).analyze();
    expect(editorScan.violations).toEqual([]);

    const preview = await openPreview(page);
    const previewScan = await new AxeBuilder({ page })
      .include('.preview-overlay')
      .withTags(wcagTags)
      .analyze();
    expect(previewScan.violations).toEqual([]);

    await preview.getByRole('button', { name: 'Enviar formulario' }).click();
    await expect(preview.locator('.pfield__error')).toHaveCount(2);
    const errorScan = await new AxeBuilder({ page })
      .include('.preview-overlay')
      .withTags(wcagTags)
      .analyze();
    expect(errorScan.violations).toEqual([]);
  });
});

test.describe('Panel de propiedades', () => {
  test('edita etiqueta, obligatoriedad, validaciones y condición de visibilidad', async ({
    page,
  }) => {
    const panel = inspector(page);

    // Etiqueta y obligatoriedad del primer campo.
    await cards(page).first().locator('.field-card__main').click();
    await expect(page.getByTestId('prop-label')).toHaveValue('Nombre completo');
    await page.getByTestId('prop-label').fill('Tu nombre');
    await expect(cards(page).first().locator('.field-card__label')).toHaveText('Tu nombre');
    await expect(page.getByTestId('prop-required')).toHaveAttribute('aria-checked', 'true');
    await page.getByTestId('prop-required').click();
    await expect(page.getByTestId('prop-required')).toHaveAttribute('aria-checked', 'false');
    await expect(cards(page).first().locator('.badge-required')).toHaveCount(0);
    await page.getByTestId('prop-required').click();
    await expect(cards(page).first().locator('.badge-required')).toHaveCount(1);

    // Nuevo campo de fecha con validación de rango y condición encadenada.
    await page.getByTestId('palette-date').click();
    await expect(cards(page)).toHaveCount(8);
    await page.getByTestId('prop-label').fill('Fecha de nacimiento');
    await page.getByTestId('prop-required').click();
    await expect(page.getByTestId('prop-required')).toHaveAttribute('aria-checked', 'true');
    await panel.getByLabel('Fecha mínima').fill('2026-01-01');
    await panel.getByLabel('Fecha máxima').fill('2026-12-31');
    const dateCard = cards(page).last();
    await expect(dateCard.locator('.field-card__meta')).toContainText(
      'Fecha · Entre 01/01/2026 y 31/12/2026',
    );

    await page.getByTestId('prop-visibility-toggle').click();
    await expect(page.getByTestId('prop-visibility-toggle')).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await expect(page.getByTestId('condition-source')).toHaveValue('nombre');
    await page.getByTestId('condition-source').selectOption('razon-social');
    await expect(page.getByTestId('condition-operator')).toHaveValue('equals');
    await page.getByTestId('condition-value').fill('Estudio Norte');
    await expect(dateCard.locator('.field-card__condition')).toContainText(
      'Visible si «Razón social» es igual a «Estudio Norte»',
    );
    await panel.getByTestId('condition-operator').selectOption('answered');
    await expect(dateCard.locator('.field-card__condition')).toContainText(
      'Visible si «Razón social» tiene respuesta',
    );
    await panel.getByTestId('condition-operator').selectOption('equals');
    await panel.getByTestId('condition-value').fill('Estudio Norte');
    await expect(panel.locator('.condition-preview')).toHaveText(
      'Visible si «Razón social» es igual a «Estudio Norte»',
    );

    // Validación numérica con decimales.
    await cardByLabel(page, 'Presupuesto estimado (€)').locator('.field-card__main').click();
    await panel.getByLabel('Valor mínimo').fill('250');
    await panel.getByLabel('Valor máximo').fill('250.5');
    await panel.getByLabel('Valor máximo').blur();
    await expect(cardByLabel(page, 'Presupuesto estimado (€)').locator('.field-card__meta')).toContainText(
      'Número · Entre 250 y 250,5',
    );

    // Al seleccionar «Razón social», los orígenes excluyen los campos que crearían ciclos.
    await cardByLabel(page, 'Razón social').locator('.field-card__main').click();
    const sourcesForRazon = await panel
      .getByTestId('condition-source')
      .locator('option')
      .allTextContents();
    expect(sourcesForRazon).toEqual(
      expect.arrayContaining(['Tu nombre (Texto)', 'Tipo de solicitante (Selección)']),
    );
    expect(sourcesForRazon.join('|')).not.toContain('CIF');
    expect(sourcesForRazon.join('|')).not.toContain('Fecha de nacimiento');
    expect(sourcesForRazon.join('|')).not.toContain('Razón social');
    // El campo origen actual sigue siendo válido.
    await expect(panel.getByTestId('condition-source')).toHaveValue('tipo');
    await expect(panel.getByTestId('condition-value')).toHaveValue('empresa');

    // «Tipo de solicitante» es la raíz de la cadena: solo «Tu nombre» puede ser su origen.
    await cardByLabel(page, 'Tipo de solicitante').locator('.field-card__main').click();
    await page.getByTestId('prop-visibility-toggle').click();
    await expect(page.getByTestId('condition-source').locator('option')).toHaveText([
      'Tu nombre (Texto)',
    ]);
    await page.getByTestId('prop-visibility-toggle').click();
  });

  test('edita las opciones de un select sin romper las condiciones existentes', async ({ page }) => {
    const panel = inspector(page);
    await cardByLabel(page, 'Tipo de solicitante').locator('.field-card__main').click();
    await expect(panel.getByLabel('Texto de la opción 1')).toHaveValue('Persona física');
    await expect(panel.getByLabel('Texto de la opción 2')).toHaveValue('Empresa');
    await panel.getByLabel('Texto de la opción 2').fill('Empresa grande');
    await panel.getByRole('button', { name: 'Añadir opción' }).click();
    await panel.getByLabel('Texto de la opción 3').fill('Cooperativa');
    await expect(panel.locator('.option-row')).toHaveCount(3);

    const preview = await openPreview(page);
    const select = preview.getByLabel('Tipo de solicitante', { exact: true });
    await expect(select.locator('option')).toHaveText([
      'Selecciona una opción',
      'Persona física',
      'Empresa grande',
      'Cooperativa',
    ]);
    await select.selectOption({ label: 'Empresa grande' });
    await expect(preview.locator('.pfield__label')).toHaveText([
      'Nombre completo',
      'Tipo de solicitante',
      'Razón social',
      'Presupuesto estimado (€)',
    ]);
  });

  test('al eliminar un campo origen se desactivan las reglas que dependían de él', async ({
    page,
  }) => {
    // «CIF» dependía de «Razón social»: al borrar la razón social, su regla se desactiva.
    await page.getByRole('button', { name: 'Eliminar «Razón social»' }).click();
    await expect(cards(page)).toHaveCount(6);
    await expect(page.locator('.toast')).toContainText(
      'Se desactivó 1 regla de visibilidad porque dependía del campo eliminado.',
    );
    await expect(cardByLabel(page, 'CIF').locator('.field-card__condition')).toHaveCount(0);

    // «Presupuesto estimado» dependía de «Tipo de solicitante».
    await page.getByRole('button', { name: 'Eliminar «Tipo de solicitante»' }).click();
    await expect(cards(page)).toHaveCount(5);
    await expect(
      cardByLabel(page, 'Presupuesto estimado (€)').locator('.field-card__condition'),
    ).toHaveCount(0);
    // Los eslabones que no dependían directamente del tipo conservan su regla.
    await expect(
      cardByLabel(page, 'Fecha de inicio prevista').locator('.field-card__condition'),
    ).toHaveCount(1);

    // Al borrar el presupuesto se desactivan a la vez sus dos campos dependientes.
    await page.getByRole('button', { name: 'Eliminar «Presupuesto estimado (€)»' }).click();
    await expect(cards(page)).toHaveCount(4);
    await expect(page.locator('.toast')).toContainText(
      'Se desactivaron 2 reglas de visibilidad porque dependían del campo eliminado.',
    );
    await expect(page.locator('.field-card__condition')).toHaveCount(0);
  });
});

test.describe('Vista previa y lógica condicional', () => {
  test('valida, encadena condiciones, oculta dependientes y resume el envío', async ({ page }) => {
    const preview = await openPreview(page);
    const visibleLabels = () => preview.locator('.pfield__label').allTextContents();

    expect(await visibleLabels()).toEqual(['Nombre completo', 'Tipo de solicitante']);

    // Envío vacío: errores accesibles y foco en el primer campo inválido.
    await preview.getByRole('button', { name: 'Enviar formulario' }).click();
    await expect(preview.locator('.pfield__error')).toHaveText([
      'Este campo es obligatorio.',
      'Selecciona una opción.',
    ]);
    await expect(preview.locator('.form-error-summary')).toContainText(
      'Revisa los 2 campos marcados antes de enviar.',
    );
    await expect(preview.locator('#preview-nombre')).toBeFocused();
    await expect(preview.locator('#preview-nombre')).toHaveAttribute('aria-invalid', 'true');

    // Con «Persona física» solo se envían los dos campos raíz.
    await preview.getByLabel('Nombre completo', { exact: true }).fill('Ana');
    await preview.getByLabel('Tipo de solicitante', { exact: true }).selectOption({
      label: 'Persona física',
    });
    await expect(preview.locator('.pfield__error')).toHaveCount(0);
    await preview.getByRole('button', { name: 'Enviar formulario' }).click();
    await expect(preview.locator('.preview-success h1')).toHaveText('¡Respuesta enviada!');
    await expect(preview.locator('.response-row')).toHaveText([
      'Nombre completoAna',
      'Tipo de solicitantePersona física',
    ]);
    await expect(preview.locator('#preview-success-heading')).toBeFocused();

    // «Probar de nuevo» limpia el formulario y devuelve el foco al título.
    await preview.getByRole('button', { name: 'Probar de nuevo' }).click();
    await expect(preview.locator('#preview-heading')).toBeFocused();
    await expect(preview.getByLabel('Nombre completo', { exact: true })).toHaveValue('');

    // Cadena completa: Tipo -> Razón social -> CIF; Tipo -> Presupuesto -> Fecha / Documento.
    await preview.getByLabel('Nombre completo', { exact: true }).fill('Ana García');
    await preview.getByLabel('Tipo de solicitante', { exact: true }).selectOption({
      label: 'Empresa',
    });
    await expect(preview.locator('.preview-progress__meta')).toContainText(
      '2 de 4 campos completados',
    );
    expect(await visibleLabels()).toEqual([
      'Nombre completo',
      'Tipo de solicitante',
      'Razón social',
      'Presupuesto estimado (€)',
    ]);

    await preview.getByLabel('Razón social', { exact: true }).fill('Estudio Norte S.L.');
    expect(await visibleLabels()).toEqual([
      'Nombre completo',
      'Tipo de solicitante',
      'Razón social',
      'CIF',
      'Presupuesto estimado (€)',
    ]);

    const budget = preview.getByLabel('Presupuesto estimado (€)', { exact: true });
    await budget.fill('5000');
    await expect(preview.locator('.pfield__label')).toHaveText([
      'Nombre completo',
      'Tipo de solicitante',
      'Razón social',
      'CIF',
      'Presupuesto estimado (€)',
      'Fecha de inicio prevista',
    ]);
    await budget.fill('12000');
    expect(await visibleLabels()).toEqual([
      'Nombre completo',
      'Tipo de solicitante',
      'Razón social',
      'CIF',
      'Presupuesto estimado (€)',
      'Fecha de inicio prevista',
      'Documento adjunto',
    ]);

    // Si se cambia el tipo, toda la cadena se oculta aunque los valores sigan guardados.
    await preview.getByLabel('Tipo de solicitante', { exact: true }).selectOption({
      label: 'Persona física',
    });
    expect(await visibleLabels()).toEqual(['Nombre completo', 'Tipo de solicitante']);
    await preview.getByLabel('Tipo de solicitante', { exact: true }).selectOption({
      label: 'Empresa',
    });
    expect(await visibleLabels()).toEqual([
      'Nombre completo',
      'Tipo de solicitante',
      'Razón social',
      'CIF',
      'Presupuesto estimado (€)',
      'Fecha de inicio prevista',
      'Documento adjunto',
    ]);

    // Archivo no permitido: error de validación; al quitarlo, desaparece.
    const fileInput = preview.locator('input[type="file"]');
    await fileInput.setInputFiles({
      name: 'malware.exe',
      mimeType: 'application/octet-stream',
      buffer: Buffer.from('no permitido'),
    });
    await preview.getByLabel('CIF', { exact: true }).fill('B12345678');
    await preview.getByLabel('Fecha de inicio prevista', { exact: true }).fill('2027-01-15');
    await preview.getByLabel('Presupuesto estimado (€)', { exact: true }).fill('15000');
    await preview.getByRole('button', { name: 'Enviar formulario' }).click();
    await expect(preview.locator('.pfield__error')).toHaveText([
      'El archivo «malware.exe» no tiene un formato permitido. Usa: pdf, png, jpg.',
    ]);
    await expect(preview.locator('.form-error-summary')).toContainText(
      'Revisa el campo marcado antes de enviar.',
    );

    await preview.getByRole('button', { name: 'Quitar malware.exe' }).click();
    await expect(preview.locator('.pfield__error')).toHaveCount(0);
    await fileInput.setInputFiles({
      name: 'pliego.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('contenido de prueba'),
    });
    await expect(preview.locator('.file-chip__name')).toHaveText('pliego.pdf');

    await preview.getByRole('button', { name: 'Enviar formulario' }).click();
    await expect(preview.locator('.preview-success h1')).toHaveText('¡Respuesta enviada!');
    await expect(preview.locator('.response-row')).toHaveText([
      'Nombre completoAna García',
      'Tipo de solicitanteEmpresa',
      'Razón socialEstudio Norte S.L.',
      'CIFB12345678',
      'Presupuesto estimado (€)15.000',
      'Fecha de inicio prevista15/01/2027',
      'Documento adjuntopliego.pdf (19 B)',
    ]);

    await preview.getByRole('button', { name: 'Volver al editor' }).first().click();
    await expect(preview).toHaveCount(0);
  });

  test('valida formatos de texto, números y fechas en tiempo real', async ({ page }) => {
    const preview = await openPreview(page);
    // Configuración rápida a través del editor no es necesaria: usamos el ejemplo
    // (nombre 2..80, presupuesto 100..500000) y comprobamos los mensajes al salir.
    await preview.getByLabel('Nombre completo', { exact: true }).fill('A');
    await preview.getByLabel('Nombre completo', { exact: true }).blur();
    await expect(preview.locator('.pfield__error')).toHaveText([
      'Escribe al menos 2 caracteres.',
    ]);
    await preview.getByLabel('Nombre completo', { exact: true }).fill('Ana');
    await expect(preview.locator('.pfield__error')).toHaveCount(0);

    await preview.getByLabel('Tipo de solicitante', { exact: true }).selectOption({
      label: 'Empresa',
    });
    const budget = preview.getByLabel('Presupuesto estimado (€)', { exact: true });
    await budget.fill('50');
    await budget.blur();
    await expect(preview.locator('.pfield__error')).toHaveText([
      'El valor debe ser mayor o igual que 100.',
    ]);
    await budget.fill('600000');
    await expect(preview.locator('.pfield__error')).toHaveText([
      'El valor debe ser menor o igual que 500.000.',
    ]);
    await budget.fill('1000');
    await expect(preview.locator('.pfield__error')).toHaveCount(0);

    const date = preview.getByLabel('Fecha de inicio prevista', { exact: true });
    await date.fill('2027-06-15');
    await date.blur();
    await expect(preview.locator('.pfield__error')).toHaveCount(0);
    await expect(preview.locator('.pfield__label')).toHaveText([
      'Nombre completo',
      'Tipo de solicitante',
      'Razón social',
      'Presupuesto estimado (€)',
      'Fecha de inicio prevista',
    ]);
  });
});

test.describe('Importar y exportar JSON', () => {
  test('exporta el esquema como archivo JSON descargable', async ({ page }) => {
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Exportar' }).click(),
    ]);
    expect(download.suggestedFilename()).toBe('solicitud-de-proyecto.schema.json');
    const filePath = await download.path();
    expect(filePath).toBeTruthy();
    const exported = JSON.parse(await readFile(filePath as string, 'utf8'));
    expect(exported.version).toBe(1);
    expect(exported.title).toBe('Solicitud de proyecto');
    expect(exported.fields).toHaveLength(7);
    expect(exported.fields[2]).toMatchObject({
      id: 'razon-social',
      type: 'text',
      label: 'Razón social',
      required: true,
      visibility: { enabled: true, sourceId: 'tipo', operator: 'equals', value: 'empresa' },
    });
    expect(exported.fields[6].visibility).toMatchObject({
      sourceId: 'presupuesto',
      operator: 'gt',
      value: '10000',
    });
    await expect(page.locator('.toast')).toContainText(
      'Esquema exportado como «solicitud-de-proyecto.schema.json».',
    );
  });

  test('importa un esquema con dependencias encadenadas y lo hace funcionar en vista previa', async ({
    page,
  }) => {
    await uploadJson(page, CUSTOM_SCHEMA, 'mini-encuesta.json');
    await expect(cards(page)).toHaveCount(3);
    expect(await labels(page)).toEqual([
      '¿Cómo te llamas?',
      '¿Cuántos proyectos?',
      'Cuéntanos más',
    ]);
    await expect(page.getByLabel('Título del formulario')).toHaveValue('Mini encuesta');
    await expect(page.getByTestId('prop-label')).toHaveValue('¿Cuántos proyectos?');
    await expect(page.locator('.toast')).toContainText(
      'Esquema importado correctamente (3 campos).',
    );

    const preview = await openPreview(page);
    const visibleLabels = () => preview.locator('.pfield__label').allTextContents();
    expect(await visibleLabels()).toEqual(['¿Cómo te llamas?']);

    await preview.getByLabel('¿Cómo te llamas?', { exact: true }).fill('Marta');
    expect(await visibleLabels()).toEqual(['¿Cómo te llamas?', '¿Cuántos proyectos?']);

    const projects = preview.getByLabel('¿Cuántos proyectos?', { exact: true });
    await projects.fill('10');
    await expect(preview.locator('.pfield__label')).toHaveText([
      '¿Cómo te llamas?',
      '¿Cuántos proyectos?',
    ]);
    await projects.fill('11');
    await expect(preview.locator('.pfield__label')).toHaveText([
      '¿Cómo te llamas?',
      '¿Cuántos proyectos?',
      'Cuéntanos más',
    ]);
    await projects.fill('3');
    await expect(preview.locator('.pfield__label')).toHaveText([
      '¿Cómo te llamas?',
      '¿Cuántos proyectos?',
    ]);
  });

  test('sanea ciclos al importar: desactiva la regla conflictiva y el formulario sigue funcionando', async ({
    page,
  }) => {
    await uploadJson(page, CYCLIC_SCHEMA, 'ciclo.json');
    await expect(cards(page)).toHaveCount(4);
    await expect(page.locator('.toast')).toContainText('Esquema importado con 1 ajuste');
    await expect(page.locator('.toast')).toContainText(
      'Se desactivó la condición de «Campo B» porque creaba una dependencia circular.',
    );

    // A -> B se conserva; B -> A (la que cerraba el ciclo) se desactiva; C -> B se conserva.
    await expect(cards(page).nth(0).locator('.field-card__condition')).toContainText(
      'Visible si «Campo B» tiene respuesta',
    );
    await expect(cards(page).nth(1).locator('.field-card__condition')).toHaveCount(0);
    await expect(cards(page).nth(2).locator('.field-card__condition')).toContainText(
      'Visible si «Campo B» tiene respuesta',
    );

    const preview = await openPreview(page);
    const visibleLabels = () => preview.locator('.pfield__label').allTextContents();
    expect(await visibleLabels()).toEqual(['Campo B', 'Campo D']);

    await preview.getByLabel('Campo B', { exact: true }).fill('hola');
    await expect(preview.locator('.pfield__label')).toHaveText([
      'Campo A',
      'Campo B',
      'Campo C',
      'Campo D',
    ]);
    await preview.getByLabel('Campo B', { exact: true }).fill('');
    await expect(preview.locator('.pfield__label')).toHaveText(['Campo B', 'Campo D']);
  });

  test('rechaza JSON mal formado o con estructura inválida sin alterar el formulario actual', async ({
    page,
  }) => {
    await uploadJson(page, '{ "fields": [ esto no es json', 'roto.json');
    await expect(page.locator('.toast.is-error')).toContainText('no contiene JSON válido');
    await expect(cards(page)).toHaveCount(7);
    expect(await labels(page)).toEqual(SEED_ORDER);

    await uploadJson(page, { title: 'Sin lista', fields: 'no es un array' }, 'invalido.json');
    await expect(page.locator('.toast.is-error')).toContainText('falta la lista «fields»');
    await expect(cards(page)).toHaveCount(7);

    await uploadJson(
      page,
      { fields: [{ id: 'x', type: 'color', label: 'Color favorito' }] },
      'tipo-desconocido.json',
    );
    await expect(page.locator('.toast.is-error')).toContainText(
      'El campo 1 tiene un tipo no admitido («color»)',
    );
    await expect(cards(page)).toHaveCount(7);
  });
});

test.describe('Vaciar lienzo y estados vacíos', () => {
  test('pide confirmación, muestra estados vacíos y permite empezar de nuevo', async ({ page }) => {
    page.once('dialog', (dialog) => dialog.dismiss());
    await page.getByRole('button', { name: 'Vaciar lienzo' }).click();
    await expect(cards(page)).toHaveCount(7);

    page.once('dialog', (dialog) => dialog.accept());
    await page.getByRole('button', { name: 'Vaciar lienzo' }).click();
    await expect(cards(page)).toHaveCount(0);
    await expect(page.locator('.count-chip')).toHaveText('0 campos');
    await expect(page.locator('.canvas-empty h3')).toHaveText('Tu formulario empieza aquí');
    await expect(page.locator('.inspector-empty h2')).toHaveText('Nada que configurar todavía');
    await expect(announcement(page)).toHaveText(
      'Lienzo vaciado. Se eliminaron todos los campos.',
    );

    const preview = await openPreview(page);
    await expect(preview.locator('.preview-empty h2')).toHaveText('Aún no hay campos que mostrar');
    await preview
      .locator('.preview-empty')
      .getByRole('button', { name: 'Volver al editor' })
      .click();
    await expect(preview).toHaveCount(0);

    await page.locator('.canvas-empty').getByRole('button', { name: 'Añadir un campo de texto' }).click();
    await expect(cards(page)).toHaveCount(1);
    await expect(page.getByTestId('prop-label')).toHaveValue('Campo de texto');
    await expect(page.locator('.count-chip')).toHaveText('1 campo');
  });
});

test.describe('Diseño responsive', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('no hay desbordamiento horizontal en el editor ni en la vista previa', async ({ page }) => {
    const viewportWidth = await page.evaluate(() => window.innerWidth);
    expect(viewportWidth).toBe(390);
    const builderOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(builderOverflow).toBeLessThanOrEqual(0);

    const preview = await openPreview(page);
    await preview.getByLabel('Tipo de solicitante', { exact: true }).selectOption({
      label: 'Empresa',
    });
    await expect(preview.locator('.pfield__label')).toHaveCount(4);
    const previewOverflow = await preview.evaluate(
      (element) => element.scrollWidth - element.clientWidth,
    );
    expect(previewOverflow).toBeLessThanOrEqual(1);

    // La paleta y el panel son utilizables en móvil: añadir campo y editarlo.
    await page.keyboard.press('Escape');
    await page.getByTestId('palette-file').click();
    await expect(cards(page)).toHaveCount(8);
    await expect(page.getByTestId('prop-label')).toHaveValue('Campo de archivo');
  });
});
