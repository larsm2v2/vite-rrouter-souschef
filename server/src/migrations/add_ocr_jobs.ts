import db from "../05_frameworks/database/connection";

export async function migrateAddOcrJobs() {
  await db.query(`
    CREATE TABLE IF NOT EXISTS ocr_jobs (
      id SERIAL PRIMARY KEY,
      job_id VARCHAR(255) UNIQUE NOT NULL,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      status VARCHAR(50) NOT NULL DEFAULT 'pending',
      file_paths TEXT[],
      ocr_text TEXT,
      result JSONB,
      error TEXT,
      processing_time_ms INTEGER,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW(),
      CONSTRAINT ocr_jobs_status_check
        CHECK (status IN ('pending', 'processing', 'completed', 'failed'))
    );
    CREATE INDEX IF NOT EXISTS idx_ocr_jobs_user_id ON ocr_jobs(user_id);
    CREATE INDEX IF NOT EXISTS idx_ocr_jobs_status ON ocr_jobs(status);
    CREATE INDEX IF NOT EXISTS idx_ocr_jobs_created_at ON ocr_jobs(created_at DESC);
  `);
}
