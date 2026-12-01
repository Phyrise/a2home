import { expect, test } from '@playwright/test';
import { openApp, PHONE, sheet } from './helpers';

test.use({ viewport: PHONE });

test('une tâche sans urgence a sa liste et peut être prise en charge', async ({ page }) => {
  await openApp(page, 'maison');
  await page.getByRole('button', { name: 'Ajouter une tâche sans urgence' }).click();
  const taskForm = sheet(page, 'Nouvelle tâche');
  await expect(taskForm.getByRole('switch', { name: 'Quand on aura le temps' })).toBeChecked();
  await taskForm.locator('#task-title').fill('Trier les photos');
  await taskForm.getByRole('button', { name: 'Ajouter', exact: true }).click();
  const someday = page.getByRole('list', { name: 'Tâches sans urgence' });
  await expect(someday.getByRole('checkbox', { name: 'Trier les photos' })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Tâches d’aujourd’hui' }).getByText('Trier les photos')).toHaveCount(0);

  await someday.getByRole('button', { name: /Options.*Trier les photos/u }).click();
  await sheet(page, 'Trier les photos').getByRole('button', { name: 'Arthur s’en occupe', exact: true }).click();
  await expect(someday.getByText('Arthur s’en occupe')).toBeVisible();
  await page.reload();
  await expect(someday.getByText('Arthur s’en occupe')).toBeVisible();
  await someday.getByRole('checkbox', { name: 'Trier les photos' }).click();
  await expect(someday.getByRole('checkbox', { name: 'Trier les photos' })).toHaveCount(0);
  await page.getByText('Fait aujourd’hui', { exact: true }).click();
  await expect(page.getByRole('checkbox', { name: 'Trier les photos (annuler)' })).toBeVisible();
});

test('recherche, édition et suspension d’une routine', async ({ page }, testInfo) => {
  await openApp(page, 'maison');
  await page.getByRole('button', { name: 'Ajouter une tâche', exact: true }).click();
  const taskForm = sheet(page, 'Nouvelle tâche');
  await taskForm.locator('#task-title').fill('Vérifier le filtre');
  await taskForm.getByRole('radio', { name: 'Chaque jour' }).click();
  await taskForm.getByRole('button', { name: 'Ajouter', exact: true }).click();

  const openRoutines = page.getByRole('button', { name: 'Toutes les routines', exact: true });
  await openRoutines.click();
  const routines = sheet(page, 'Toutes les routines');
  await routines.getByRole('searchbox').fill('verifier');
  await routines.getByRole('button', { name: 'Modifier Vérifier le filtre' }).click();
  const edit = sheet(page, 'Modifier la tâche');
  await edit.locator('#task-title').fill('Vérifier le filtre à eau');
  await edit.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(edit).toBeHidden();
  await routines.getByRole('button', { name: 'Suspendre Vérifier le filtre à eau' }).click();
  await expect(routines.getByText(/En pause/u)).toBeVisible();
  for (const viewport of [PHONE, { width: 1440, height: 900 }]) {
    await page.setViewportSize(viewport);
    await routines.screenshot({ path: testInfo.outputPath(`routines-${viewport.width}.png`) });
  }
  await page.keyboard.press('Escape');
  await expect(page.getByRole('checkbox', { name: 'Vérifier le filtre à eau', exact: true })).toHaveCount(0);
  await openRoutines.click();
  await routines.getByRole('button', { name: 'Reprendre Vérifier le filtre à eau' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('checkbox', { name: 'Vérifier le filtre à eau', exact: true })).toBeVisible();
});
