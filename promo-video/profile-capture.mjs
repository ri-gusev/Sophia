import { expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { open, realpath } from "node:fs/promises";
import { basename, dirname, isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";
import { INTRO_LESSONS } from "../src/features/course-lesson/lesson-data.ts";
import { hashPassword } from "../src/features/account/server/credentials.ts";
import { openAccountDatabase } from "../src/features/account/server/database.ts";

const demoName = "Демо-профиль";
const demoEmail = "sophia-demo@example.test";

export async function seedDemoAccount(database) {
  const work = await realpath(fileURLToPath(new URL("./work/", import.meta.url)));
  const run = await realpath(dirname(database));
  if (!isAbsolute(database) || basename(database) !== "accounts.sqlite"
    || dirname(run) !== work || !basename(run).startsWith("capture-")) {
    throw new Error("The demo account requires a new database in the isolated capture directory.");
  }

  const path = join(run, "accounts.sqlite");
  const file = await open(path, "wx", 0o600);
  await file.close();
  const password = `Local Sophia recording ${randomUUID()}`;
  const passwordHash = await hashPassword(password);
  const now = Date.now();
  const db = openAccountDatabase(path);
  try {
    db.prepare(`INSERT INTO account_users
      (id, email, display_name, password_hash, email_verified_at, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`).run(randomUUID(), demoEmail, demoName, passwordHash, now, now, now);
  } finally {
    db.close();
  }
  return { email: demoEmail, password };
}

export async function prepareDemoProgress(page, origin) {
  const url = new URL(origin);
  if (url.origin !== origin || url.hostname !== "127.0.0.1" || url.protocol !== "http:") {
    throw new Error("The demo progress requires the isolated loopback server.");
  }
  const session = await page.request.get(`${origin}/api/progress`);
  if (!session.ok()) throw new Error(`Demo progress session returned HTTP ${session.status()}.`);
  const { accountId } = await session.json();

  async function record(action, lessonId, sceneId) {
    const response = await page.request.post(`${origin}/api/progress`, {
      headers: { origin },
      data: { expectedAccountId: accountId, action, lessonId, sceneId },
    });
    if (!response.ok()) throw new Error(`Demo progress ${action} returned HTTP ${response.status()}.`);
  }

  const finishedLesson = INTRO_LESSONS["plato-introduction"];
  for (const scene of finishedLesson.scenes.slice(0, -1)) {
    await record("confirm", finishedLesson.id, scene.id);
  }
  await record("finish", finishedLesson.id, finishedLesson.scenes.at(-1).id);
  const nextLesson = INTRO_LESSONS["plato-virtue-definition"];
  await record("resume", nextLesson.id, nextLesson.scenes[0].id);
}

export async function captureProfile({ page, snap, visit, position, target, settle }) {
  await visit("/profile");
  await expect(page.getByRole("heading", { name: demoName, level: 1 })).toBeVisible();
  await expect(page.locator('[data-stat="completed"] dd')).toHaveText("1");
  await expect(page.locator('[data-stat="streak"] dd')).toHaveText("1");
  await snap("profile");

  const learning = page.getByRole("region", { name: "Твоё обучение" });
  await position(learning, 106);
  await expect(learning.getByRole("link", { name: "Продолжить обучение" }).first()).toHaveAttribute(
    "href", /lesson=plato-virtue-definition/);
  const expand = learning.getByRole("button", { name: "Показать все направления" });
  await target("profile-expand", expand);
  await snap("profile-learning-closed");
  await expand.click();
  await expect(learning.getByRole("article", { name: "Сократ и рождение философского вопроса" })).toBeVisible();
  await settle();
  await snap("profile-learning");

  const activity = page.getByRole("region", { name: "Активность обучения" });
  await position(activity, 106);
  const completedDay = activity.locator('button[data-date][data-level="1"]').last();
  await target("profileActivity", completedDay);
  await completedDay.hover();
  await expect(page.getByRole("tooltip")).toBeVisible();
  await settle();
  await snap("profile-activity");
  await page.keyboard.press("Escape");

  const library = page.getByRole("region", { name: "Моя библиотека" });
  await position(library, 106);
  await expect(library.getByRole("article", { name: "Менон", exact: true })).toBeVisible();
  const bookmarks = library.getByText("Мои закладки", { exact: true });
  await target("profile-bookmarks", bookmarks);
  await bookmarks.click();
  await expect(library.getByRole("group", { name: "Мои закладки" })
    .getByRole("link", { name: "Открыть в книге" }).first()).toBeVisible();
  await settle();
  await snap("profile-library-bookmarks");
  await bookmarks.click();
  const quotes = library.getByText("Мой цитатник", { exact: true });
  await target("profile-quotes", quotes);
  await quotes.click();
  const quote = library.getByRole("group", { name: "Мой цитатник" }).locator("blockquote").first();
  await expect(quote).toBeVisible();
  await settle();
  await snap("profile-library");

  await position(page.getByRole("heading", { name: demoName, level: 1 }), 118);
  const settingsLink = page.getByRole("link", { name: "Настройки аккаунта" });
  await target("profileSettings", settingsLink);
  await settingsLink.click();
  const settings = page.getByRole("region", { name: "Настройки аккаунта" });
  await expect(settings.getByRole("heading", { name: "Настройки аккаунта" })).toBeInViewport();
  await settings.getByText("Личные данные", { exact: true }).click();
  await expect(settings.getByRole("button", { name: "Изменить имя" })).toBeVisible();
  await position(settings, 106);
  await settle();
  await snap("profile-settings");
}
