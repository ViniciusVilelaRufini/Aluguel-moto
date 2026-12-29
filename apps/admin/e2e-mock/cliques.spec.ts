import { expect, test } from '@playwright/test';
import { loginMocked } from './login';
import { shot } from './helpers';
import { openVehicle } from './deep/util';

/** Cliques simples no dia a dia (spec 2026-12-29). */
test('ficha: bloquear com motivo pronto em três cliques', async ({ page }) => {
  const mock = await loginMocked(page);
  await openVehicle(page, 'VLT-002');
  await page.waitForTimeout(500);
  await shot(page, 'cliques-ficha');
  await page.getByTestId('cmd-lock').click();
  await page.getByRole('button', { name: 'Suspeita de roubo' }).click();
  await expect(page.getByTestId('reason-input')).toHaveValue('Suspeita de roubo');
  await shot(page, 'cliques-motivo');
  await page.getByTestId('confirm-action').click();
  await expect.poll(() => mock.calls.filter((c) => c.method === 'POST' && /commands$/.test(c.path)).map((c) => c.body)).toEqual([{ type: 'lock', reason: 'Suspeita de roubo' }]);
});

test('alertas: "Eu resolvo" assume em um clique', async ({ page }) => {
  const mock = await loginMocked(page);
  await page.goto('/alerts');
  await page.getByTestId('alert-take').first().click();
  await expect(page.getByText('Alerta atribuído a você')).toBeVisible();
  expect(mock.calls.filter((c) => /assign$/.test(c.path)).map((c) => c.body)).toEqual([{ assigneeId: 'staff-admin' }]);
});

test('alertas: Bloquear na linha pede o motivo e abre a ficha da moto', async ({ page }) => {
  const mock = await loginMocked(page);
  await page.goto('/alerts');
  await page.getByTestId('alert-lock').first().waitFor();
  await shot(page, 'cliques-alertas');
  await page.getByTestId('alert-lock').first().click();
  await page.getByRole('button', { name: 'Fora da área' }).click();
  await page.getByTestId('confirm-action').click();
  await expect(page).toHaveURL(/\/fleet\/?\?vehicle=/);
  expect(mock.calls.filter((c) => c.method === 'POST' && /commands$/.test(c.path)).map((c) => c.body)).toEqual([{ type: 'lock', reason: 'Fora da área' }]);
});

for (const vp of [{ width: 1440, height: 700 }, { width: 800, height: 900 }, { width: 390, height: 844 }]) {
  test(`menu cabe em ${vp.width}x${vp.height}`, async ({ page }) => {
    await page.setViewportSize(vp);
    await loginMocked(page);
    await page.goto('/alerts');
    await page.getByTestId('alerts-table').waitFor();
    if (vp.width < 640) await page.locator('.nav-toggle').click();
    await expect(page.locator('.nav-logout')).toBeInViewport();
    await page.waitForTimeout(400);
    await shot(page, `cliques-menu-${vp.width}`);
    if (vp.width < 640) { await page.locator('.nav-scrim').click({ position: { x: 380, y: 400 } }); await page.waitForTimeout(400); await shot(page, 'cliques-alertas-390');
      await expect(page.getByTestId('alerts-table').getByRole('button', { name: 'Resolver' }).first()).toBeInViewport({ ratio: 1 }); }
  });
}

/** Abaixo de 1024 px a ficha tem 320 px: "Desbloquear" passava da borda e criava rolagem lateral. */
for (const width of [1440, 928, 390]) {
  test(`ficha sem rolagem lateral, com Bloquear e Desbloquear inteiros, em ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 889 });
    await loginMocked(page);
    await openVehicle(page, 'VLT-002');
    const unlock = page.getByTestId('cmd-unlock');
    await unlock.scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    await shot(page, `cliques-ficha-${width}`);
    const panel = page.locator('.side-panel');
    expect(await panel.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    for (const b of [page.getByTestId('cmd-lock'), unlock]) await expect(b).toBeInViewport({ ratio: 1 });
  });
}

for (const width of [1440, 1280, 1024, 928, 768, 700, 390]) {
  test(`alertas: ações de cada linha inteiras, sem rolar para o lado, em ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 889 });
    await loginMocked(page);
    await page.goto('/alerts');
    const row = page.locator('.alert-actions').filter({ has: page.getByTestId('alert-lock') }).first();
    await row.waitFor();
    await page.waitForTimeout(400);
    await shot(page, `cliques-alertas-${width}`);
    for (const b of await row.getByRole('button').all()) await expect(b).toBeInViewport({ ratio: 1 });
  });
}
