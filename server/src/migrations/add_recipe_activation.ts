import db from "../05_frameworks/database/connection";

export async function migrateAddRecipeActivation(): Promise<void> {
  await db.query(`
    ALTER TABLE recipes
      ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true;
    CREATE INDEX IF NOT EXISTS idx_recipes_user_active
      ON recipes(user_id, is_active);
  `);
}
