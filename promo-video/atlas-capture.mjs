import { expect } from "@playwright/test";

export async function captureAtlas({ page, visit, snap, target, settle, revealGesture }) {
  await visit("/atlas");
  const globe = page.getByRole("region", { name: "Интерактивный глобус" });
  const year = page.getByTestId("selected-year");
  const zoom = globe.getByRole("button", { name: "Приблизить", exact: true });
  await expect(globe.getByRole("status")).toHaveText("Глобус готов", { timeout: 45_000 });
  await expect(year).toHaveText("400 г. до н. э.");
  await target("atlasZoom", zoom);
  await settle(350);
  await snap("atlas");

  if (revealGesture) await revealGesture("atlas-motion", () => zoom.click(), 1100);
  else await zoom.click();
  await settle(500);
  await snap("atlas-zoomed");

  const go = page.getByRole("button", { name: "Перейти", exact: true });
  await page.getByLabel("Точный год").fill("350");
  await target("atlasYear", go);
  await snap("atlas-year-input");
  await go.click();
  await expect(year).toHaveText("350 г. до н. э.");
  await settle(350);

  const plato = globe.getByRole("button", { name: /Философы:.*Платон/ })
    .or(globe.getByRole("button", { name: "Платон", exact: true })).first();
  if (!await plato.isVisible()) {
    await globe.getByRole("button", { name: "Исходный вид", exact: true }).click();
    await settle(650);
  }
  await expect(plato).toBeEnabled();
  await target("atlasPlato", plato);
  await snap("atlas-year");
  await plato.click();
  const bio = page.getByRole("complementary", { name: "Карточка философа" });
  await expect(bio).toBeVisible();
  const choose = bio.getByRole("button", { name: "Платон", exact: true });
  if (await choose.isVisible()) {
    await target("atlasChoosePlato", choose);
    await settle(150);
    await snap("atlas-group");
    await choose.click();
  }
  await expect(bio.getByRole("heading", { name: "Платон", exact: true })).toBeVisible();
  await expect(bio.getByRole("img", { name: "Изображение: Платон" })).toBeVisible();
  await settle(350);
  await snap("atlas-bio");
}
