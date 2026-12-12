import { randomUUID } from "crypto";
import request from "supertest";
import { app } from "../../../05_frameworks/index";
import db from "../../../05_frameworks/database/connection";
import { generateAccessToken } from "../../../utils/jwt";

describe("recipe deactivation and permanent deletion", () => {
  let ownerId: number;
  let otherId: number;
  let ownerToken: string;
  let otherToken: string;
  let recipeId: number;
  let planId: number;
  let shareToken: string;
  let sequence = 0;
  const grocery = [{ name: "flour", quantity: 1, unit: "cup", checked: false, sources: [] as string[] }];
  const auth = (token = ownerToken) => ({
    Authorization: `Bearer ${token}`,
    "X-Forwarded-For": "10.20.30.40",
  });
  const activation = (isActive: boolean) =>
    request(app)
      .patch(`/api/recipes/${recipeId}/activation`)
      .set(auth())
      .send({ isActive });

  beforeAll(async () => {
    for (const owner of [true, false]) {
      const email = `lifecycle-${randomUUID()}@example.com`;
      const user = await db.query(
        "INSERT INTO users (email, display_name) VALUES ($1, 'Lifecycle') RETURNING id",
        [email],
      );
      const id: number = user.rows[0].id;
      const token = generateAccessToken(id, email, "Lifecycle");
      if (owner) {
        ownerId = id;
        ownerToken = token;
      } else {
        otherId = id;
        otherToken = token;
      }
    }
    await db.query(
      `INSERT INTO shopping_list_versions (user_id, version, list_data)
       VALUES ($1, 1, $2)`,
      [ownerId, JSON.stringify(grocery)],
    );
  });

  beforeEach(async () => {
    shareToken = randomUUID();
    const recipe = await db.query(
      `INSERT INTO recipes (user_id, unique_id, name, slug, share_token)
       VALUES ($1, $2, 'Lifecycle Soup', $3, $4) RETURNING id`,
      [ownerId, Date.now() * 1000 + sequence++, randomUUID(), shareToken],
    );
    recipeId = recipe.rows[0].id;
    grocery[0].sources = [String(recipeId)];
    await db.query("UPDATE shopping_list_versions SET list_data = $2 WHERE user_id = $1", [ownerId, JSON.stringify(grocery)]);
    await db.query(
      `INSERT INTO recipe_ingredients (recipe_id, category, ingredients)
       VALUES ($1, 'default', '["1 cup flour"]')`,
      [recipeId],
    );
    await db.query(
      "INSERT INTO recipe_instructions (recipe_id, step_number, instruction) VALUES ($1, 1, 'Mix')",
      [recipeId],
    );
    await db.query("INSERT INTO recipe_notes (recipe_id, note) VALUES ($1, 'Keep')", [recipeId]);
    await db.query(
      "INSERT INTO recipe_serving_info (recipe_id, servings) VALUES ($1, 4)",
      [recipeId],
    );
    await db.query(
      `INSERT INTO recipe_nutrition (recipe_id, nutrition_data) VALUES ($1, '{"calories":"100"}')`,
      [recipeId],
    );
    await db.query(
      "INSERT INTO recipe_images (recipe_id, image_url) VALUES ($1, 'existing-image')",
      [recipeId],
    );
    const plan = await db.query(
      `INSERT INTO meal_plan (user_id, recipe_id, recipe_name, planned_date, meal_type)
       VALUES ($1, $2, 'Lifecycle Soup', '2026-01-05', 'dinner') RETURNING id`,
      [ownerId, recipeId],
    );
    planId = plan.rows[0].id;
    await db.query(
      `INSERT INTO recipe_completions (user_id, recipe_id, cooked_on, source, meal_plan_id)
       VALUES ($1, $2, '2026-01-05', 'meal-plan', $3)`,
      [ownerId, recipeId, planId],
    );
  });

  afterEach(async () => {
    await db.query("DELETE FROM recipes WHERE id = $1", [recipeId]);
    await db.query("DELETE FROM meal_plan WHERE user_id = $1", [ownerId]);
  });

  afterAll(async () => {
    await db.query("DELETE FROM users WHERE id = ANY($1)", [[ownerId, otherId]]);
  });

  async function assertGroceryPreserved() {
    const saved = await db.query(
      "SELECT list_data FROM shopping_list_versions WHERE user_id = $1",
      [ownerId],
    );
    expect(saved.rows[0].list_data).toEqual(grocery);
  }

  it("deactivates idempotently, preserves data and plans, and blocks new plans and shares", async () => {
    expect((await activation(false)).body).toEqual({ isActive: false });
    expect((await activation(false)).status).toBe(200);
    const active = await request(app).get("/api/recipes").set(auth());
    expect(active.status).toBe(200);
    expect(active.body).toEqual([]);
    const inactive = await request(app).get("/api/recipes?status=inactive").set(auth());
    expect(inactive.body).toEqual([expect.objectContaining({ id: String(recipeId), is_active: false })]);
    const detail = await request(app).get(`/api/recipes/${recipeId}`).set(auth());
    expect(detail.body).toMatchObject({
      is_active: false,
      ingredients: { default: ["1 cup flour"] },
      instructions: [{ number: 1, text: "Mix" }],
      notes: ["Keep"],
    });
    const planned = await db.query("SELECT recipe_id, recipe_name FROM meal_plan WHERE id = $1", [planId]);
    expect(planned.rows[0]).toEqual({ recipe_id: recipeId, recipe_name: "Lifecycle Soup" });
    await assertGroceryPreserved();

    const newPlan = await request(app).post("/api/meal-plan").set(auth()).send({
      recipeId, plannedDate: "2026-01-12", mealType: "dinner",
    });
    expect(newPlan.status).toBe(404);
    const leftovers = await request(app).post(`/api/meal-plan/${planId}/leftovers`).set(auth()).send({
      slots: [{ plannedDate: "2026-01-06", mealType: "dinner" }],
    });
    expect(leftovers.status).toBe(404);
    const copied = await request(app).post("/api/meal-plan/copy-week").set(auth()).send({
      fromStart: "2026-01-05", toStart: "2026-01-12",
    });
    expect(copied.status).toBe(201);
    expect(copied.body).toEqual([]);
    expect((await request(app).post(`/api/recipes/${recipeId}/share`).set(auth())).status).toBe(404);
    expect((await request(app).get(`/api/recipes/shared/${shareToken}`).set(auth(otherToken))).status).toBe(404);
    expect((await request(app).post(`/api/recipes/shared/${shareToken}/accept`).set(auth(otherToken))).status).toBe(404);
  });

  it("reactivates without losing details and makes the original share link and planning available again", async () => {
    expect((await activation(false)).status).toBe(200);
    expect((await activation(true)).body).toEqual({ isActive: true });
    expect((await activation(true)).status).toBe(200);
    const active = await request(app).get("/api/recipes").set(auth());
    expect(active.body).toEqual([expect.objectContaining({ id: String(recipeId), is_active: true, notes: ["Keep"] })]);
    const inactive = await request(app).get("/api/recipes?status=inactive").set(auth());
    expect(inactive.body).toEqual([]);
    expect((await request(app).get(`/api/recipes/shared/${shareToken}`).set(auth(otherToken))).status).toBe(200);
    const newPlan = await request(app).post("/api/meal-plan").set(auth()).send({
      recipeId, plannedDate: "2026-01-12", mealType: "dinner",
    });
    expect(newPlan.status).toBe(201);
    expect(newPlan.body.recipeId).toBe(recipeId);
    await assertGroceryPreserved();
  });

  it.each([true, false])("permanently deletes an active=%s recipe and cascades children while preserving plan snapshots", async (isActive) => {
    if (!isActive) expect((await activation(false)).status).toBe(200);
    const deleted = await request(app).delete(`/api/recipes/${recipeId}`).set(auth());
    expect(deleted.status).toBe(200);
    expect(deleted.body).toEqual({ message: "Recipe deleted successfully" });
    expect((await request(app).get(`/api/recipes/${recipeId}`).set(auth())).status).toBe(404);
    expect((await activation(true)).status).toBe(404);
    expect((await request(app).delete(`/api/recipes/${recipeId}`).set(auth())).status).toBe(404);
    expect((await request(app).get(`/api/recipes/shared/${shareToken}`).set(auth(otherToken))).status).toBe(404);
    for (const table of ["recipe_ingredients", "recipe_instructions", "recipe_notes", "recipe_serving_info", "recipe_nutrition", "recipe_images", "recipe_completions"]) {
      const children = await db.query(`SELECT 1 FROM ${table} WHERE recipe_id = $1`, [recipeId]);
      expect(children.rows).toEqual([]);
    }
    const plan = await db.query("SELECT recipe_id, recipe_name FROM meal_plan WHERE id = $1", [planId]);
    expect(plan.rows[0]).toEqual({ recipe_id: null, recipe_name: "Lifecycle Soup" });
    await assertGroceryPreserved();
  });

  it("requires ownership and authentication, and validates IDs and activation values", async () => {
    for (const method of ["delete", "patch"] as const) {
      const path = `/api/recipes/${recipeId}${method === "patch" ? "/activation" : ""}`;
      expect((await request(app)[method](path).send({ isActive: false })).status).toBe(401);
      expect((await request(app)[method](path).set(auth(otherToken)).send({ isActive: false })).status).toBe(404);
      const invalidPath = `/api/recipes/not-an-id${method === "patch" ? "/activation" : ""}`;
      expect((await request(app)[method](invalidPath).set(auth()).send({ isActive: false })).status).toBe(400);
      const oversizedPath = `/api/recipes/2147483648${method === "patch" ? "/activation" : ""}`;
      expect((await request(app)[method](oversizedPath).set(auth()).send({ isActive: false })).status).toBe(400);
    }
    for (const value of [undefined, "false", 0, null]) {
      expect((await request(app).patch(`/api/recipes/${recipeId}/activation`).set(auth()).send({ isActive: value })).status).toBe(400);
    }
    expect((await request(app).get("/api/recipes?status=unknown").set(auth())).status).toBe(400);
    expect((await request(app).get("/api/recipes?status=inactive").set(auth(otherToken))).body).toEqual([]);
    const saved = await db.query("SELECT is_active FROM recipes WHERE id = $1", [recipeId]);
    expect(saved.rows).toEqual([{ is_active: true }]);
  });
});
