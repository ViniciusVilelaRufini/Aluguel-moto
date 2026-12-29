import { expect, test, type Page } from '@playwright/test';
import { loginMocked } from '../login';

/** Link direto para uma moto ("Ver no mapa"): o mapa vai até ela qualquer que seja a ordem de carregamento. */
type TestMap = {
  getCenter(): { lng: number; lat: number }; jumpTo(o: unknown): void; getLayer(id: string): unknown;
  getSource(s: string): { _data: { features: { properties: { id: string }; geometry: { coordinates: [number, number] } }[] } } | undefined;
};
const mapReady = (page: Page) => page.waitForFunction(() => !!(window as unknown as { __voltiMap?: TestMap }).__voltiMap?.getLayer('vehicles'));
/** Distância, em graus, entre o centro do mapa e a moto (Infinity enquanto a frota não chegou). */
const offset = (page: Page, id: string) => page.evaluate((vid) => {
  const m = (window as unknown as { __voltiMap: TestMap }).__voltiMap;
  const f = m.getSource('fleet')?._data.features?.find((x) => x.properties.id === vid);
  if (!f) return Infinity;
  const c = m.getCenter();
  return Math.hypot(c.lng - f.geometry.coordinates[0], c.lat - f.geometry.coordinates[1]);
}, id);

/** Segura a lista da frota até `release()`: o mapa fica pronto antes dela. */
async function holdFleet(page: Page) {
  let release = () => {};
  const gate = new Promise<void>((r) => { release = r; });
  await page.route(/^http:\/\/api\.mock\.local\/vehicles(\?|$)/, async (route) => { await gate; return route.fallback(); });
  return () => release();
}

test('frota chega depois do mapa: centraliza na moto do link e mostra o pulso', async ({ page }) => {
  await loginMocked(page);
  const release = await holdFleet(page);
  await page.goto('/fleet?vehicle=veh-009');
  await mapReady(page);
  await page.waitForTimeout(500);
  release();
  await expect.poll(() => offset(page, 'veh-009'), { timeout: 5000 }).toBeLessThan(0.0005);
  await expect(page.locator('.maplibregl-marker')).not.toHaveCount(0);
});

test('centraliza uma vez só: depois de arrastar, posição nova e recarga da frota não puxam o mapa de volta', async ({ page }) => {
  const mock = await loginMocked(page);
  const release = await holdFleet(page);
  await page.goto('/fleet?vehicle=veh-009');
  await mapReady(page);
  release();
  await expect.poll(() => offset(page, 'veh-009'), { timeout: 5000 }).toBeLessThan(0.0005);
  await page.waitForTimeout(800);
  await page.evaluate(() => (window as unknown as { __voltiMap: TestMap }).__voltiMap.jumpTo({ center: [-46.6, -23.5] }));
  const at = { lat: -23.57, lng: -46.68 };
  mock.emit('vehicle.position', { vehicleId: 'veh-009', ...at, speedKmh: 5, batteryPct: 50, status: 'active', speedLimitKmh: 32, ts: new Date().toISOString() });
  // A moto andou no mapa (o evento chegou à tela), mas o centro ficou onde a pessoa deixou.
  await expect.poll(() => page.evaluate(() => (window as unknown as { __voltiMap: TestMap }).__voltiMap.getSource('fleet')!._data.features.find((x) => x.properties.id === 'veh-009')!.geometry.coordinates[0]), { timeout: 5000 }).toBeCloseTo(at.lng, 4);
  const reload = page.waitForResponse((r) => /\/vehicles(\?|$)/.test(r.url()));
  mock.emit('command.updated', { commandId: 'cmd-x', vehicleId: 'veh-009', status: 'confirmed' }); // recarrega a frota
  await reload;
  await page.waitForTimeout(800);
  const c = await page.evaluate(() => (window as unknown as { __voltiMap: TestMap }).__voltiMap.getCenter());
  expect(c.lng).toBeCloseTo(-46.6, 4);
  expect(c.lat).toBeCloseTo(-23.5, 4);
});
