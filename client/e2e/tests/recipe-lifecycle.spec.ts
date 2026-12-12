import { test, expect, type Page } from "@playwright/test";
import { prepareRecipePage, stringRecipe } from "../helpers/recipes";

async function prepareLifecycle(page: Page, { inactive = false, fail = false } = {}) {
  await prepareRecipePage(page);
  let active = !inactive;
  let deleted = false;
  const actions: string[] = [];
  await page.route(
    (url) => /^\/api\/recipes(?:\/7(?:\/activation)?)?$/.test(url.pathname),
    async (route) => {
      const url = new URL(route.request().url());
      const method = route.request().method();
      const json = (body: unknown, status = 200) => route.fulfill({
        status, contentType: "application/json", body: JSON.stringify(body),
      });
      if (method === "PATCH") {
        actions.push(`activation:${route.request().postDataJSON().isActive}`);
        if (fail) return json({ error: "Unable to change recipe" }, 500);
        active = route.request().postDataJSON().isActive;
        return json({ isActive: active });
      }
      if (method === "DELETE") {
        actions.push("delete");
        if (fail) return json({ error: "Unable to change recipe" }, 500);
        deleted = true;
        return json({ message: "Recipe deleted successfully" });
      }
      const recipe = { ...stringRecipe, is_active: active };
      if (url.pathname === "/api/recipes/7") return json(deleted ? { error: "Recipe not found" } : recipe, deleted ? 404 : 200);
      const wantsInactive = url.searchParams.get("status") === "inactive";
      return json(!deleted && wantsInactive !== active ? [recipe] : []);
    },
  );
  return actions;
}

test("deactivates with confirmation, filters active recipes, and reactivates from Deactivated recipes", async ({ page }) => {
  const actions = await prepareLifecycle(page);
  await page.route(
    (url) => url.pathname === "/api/grocery-list/version",
    (route) => route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        version: 1,
        listData: [{ name: "Saved flour", quantity: 1, unit: "cup", sources: ["7"] }],
      }),
    }),
  );
  await page.goto("/recipes/7");
  await page.getByRole("button", { name: "Deactivate recipe", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Deactivate recipe?" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  expect(actions).toEqual([]);
  await page.getByRole("button", { name: "Deactivate recipe", exact: true }).click();
  await dialog.getByRole("button", { name: "Deactivate", exact: true }).click();
  await expect(page).toHaveURL(/\/recipes\?status=inactive$/);
  await expect(page.getByRole("link", { name: "Imported Soup", exact: true })).toBeVisible();
  await page.locator('[data-action="toggle-grocery"]:visible').click();
  await expect(page.getByText("1 cup Saved flour", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByLabel("Recipe status").selectOption("active");
  await expect(page.getByRole("link", { name: "Imported Soup", exact: true })).toHaveCount(0);
  await page.getByLabel("Recipe status").selectOption("inactive");
  await page.getByRole("link", { name: "Imported Soup", exact: true }).click();
  await expect(page.getByText("This recipe is deactivated.", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "Share", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Reactivate recipe" }).click();
  await expect(page).toHaveURL(/\/recipes$/);
  await expect(page.getByRole("link", { name: "Imported Soup", exact: true })).toBeVisible();
  expect(actions).toEqual(["activation:false", "activation:true"]);
  await page.locator('[data-action="toggle-grocery"]:visible').click();
  await expect(page.getByText("1 cup Saved flour", { exact: true })).toBeVisible();
});

for (const inactive of [false, true]) {
  test(`permanently deletes an ${inactive ? "inactive" : "active"} recipe only after confirmation`, async ({ page }) => {
    const actions = await prepareLifecycle(page, { inactive });
    await page.addInitScript(() => {
      const envelope = (data: unknown) => JSON.stringify({ v: 1, savedAt: Date.now(), data });
      localStorage.setItem("souschef:v1:cook-test:cook:7", envelope({
        started: true, stepIndex: 1, checked: [], scale: 1, fontScale: 1,
      }));
      localStorage.setItem("souschef:v1:cook-test:timers:7", envelope([{
        id: "saved", label: "Saved timer", durationMs: 60000,
        endsAt: null, remainingMs: 30000, finished: false,
      }]));
    });
    await page.goto("/recipes/7");
    await page.getByRole("button", { name: "Permanently delete recipe", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Permanently delete recipe?" });
    await expect(dialog.getByText("This cannot be undone.", { exact: false })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    expect(actions).toEqual([]);
    await page.getByRole("button", { name: "Permanently delete recipe", exact: true }).click();
    await dialog.getByRole("button", { name: "Permanently delete", exact: true }).click();
    await expect(page).toHaveURL(inactive ? /\/recipes\?status=inactive$/ : /\/recipes$/);
    await expect(page.getByRole("link", { name: "Imported Soup", exact: true })).toHaveCount(0);
    expect(actions).toEqual(["delete"]);
    expect(await page.evaluate(() => [
      localStorage.getItem("souschef:v1:cook-test:cook:7"),
      localStorage.getItem("souschef:v1:cook-test:timers:7"),
    ])).toEqual([null, null]);
    await page.goto("/recipes/7");
    await expect(page.getByRole("alert")).toContainText("Could not load recipe");
    await expect(page.getByRole("button", { name: "Permanently delete recipe", exact: true })).toHaveCount(0);
  });
}

test("keeps the recipe and confirmation open when deletion fails, and supports cancellation", async ({ page }) => {
  const actions = await prepareLifecycle(page, { fail: true });
  await page.goto("/recipes/7");
  await page.getByRole("button", { name: "Permanently delete recipe", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Permanently delete recipe?" });
  await dialog.getByRole("button", { name: "Permanently delete", exact: true }).click();
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeEnabled();
  await expect(dialog).toBeVisible();
  await expect(page).toHaveURL(/\/recipes\/7$/);
  await expect(dialog.getByRole("alert")).toHaveText("Unable to change recipe");
  expect(actions).toEqual(["delete"]);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("heading", { name: "Imported Soup" })).toBeVisible();
});
