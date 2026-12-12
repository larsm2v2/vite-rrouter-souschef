<!-- docs-status -->
> **Status: superseded.** This file describes an earlier state of the project. The current document is [architecture.md](architecture.md) (section 2.5). See the [documentation index](README.md).

# Server API Documentation (summary)

This document provides a brief, high-level reference for the server and the clean-recipe microservice endpoints used by the application. It is intended as an index and quick examples — expand with full request/response schemas if you need formal API docs (OpenAPI/Swagger).

## Common notes

- Content-Type: application/json for JSON payloads.
- Authentication: endpoints marked "(auth)" require an authenticated user (see `server/docs/DEVELOPMENT.md` for auth notes).

---

## POST /clean-recipe (clean-recipe-service)

Description: Normalizes and sanitizes a recipe payload. The server uses the microservice when `CLEAN_RECIPE_SERVICE_URL` is set; otherwise a local cleaner is used as fallback.

Request example:

```json
POST /clean-recipe
Content-Type: application/json

{
  "name": "Roast Chicken",
  "ingredients": ["1 whole chicken", "salt", "pepper"],
  "instructions": "Roast at 375F for 1 hour"
}
```

Response example (200):

```json
{
  "name": "Roast Chicken",
  "slug": "roast-chicken",
  "uniqueId": "abc123",
  "ingredients": ["1 whole chicken", "salt", "pepper"],
  "instructions": [
    { "stepNumber": 1, "text": "Preheat oven to 375°F" },
    { "stepNumber": 2, "text": "Roast until done" }
  ],
  "servingInfo": { "servings": 4 }
}
```

Errors:

- 400 Bad Request — malformed JSON or missing required fields
- 500 Internal Server Error — unexpected error in microservice or local cleaner

---

## Server endpoints (examples)

These are the core endpoints the server exposes; adapt paths to your routes if they differ.

- POST /recipes — Create a new recipe (auth)

  - Request body: recipe object (the server will clean the recipe via the cleaner/microservice)
  - Response: created recipe (201)

- GET /api/recipes — List the authenticated owner's active recipes. Use
  `?status=inactive` for deactivated recipes (`status` accepts only `active` or
  `inactive`). Recipe responses include `is_active`.

- GET /api/recipes/:id — Get an owned recipe, including deactivated recipes (auth)

- PUT /api/recipes/:id — Update recipe (auth)

- PATCH /api/recipes/:id/activation — Deactivate or reactivate an owned recipe
  (auth). Body: `{ "isActive": false }` to deactivate or
  `{ "isActive": true }` to reactivate. Response: `200 { "isActive": boolean }`.
  Repeated requests are safe. Deactivation preserves recipe details, cooking
  history, existing planned meals, and grocery items. It hides the recipe from
  active lists, blocks new planned meals/leftovers and week-copy inclusion, and
  disables sharing/accepting shared copies until reactivation. Owners can still
  view, edit, cook, and add its ingredients to existing grocery lists.

- DELETE /api/recipes/:id — Permanently delete an owned active or deactivated
  recipe (auth). Response: `200 { "message": "Recipe deleted successfully" }`.
  Irreversible: related recipe rows (including image records and cooking
  history) cascade-delete. Existing meal-plan entries retain their name snapshot
  with a null recipe reference; current versioned grocery lists are preserved.
  Independent shared copies and OCR uploads are not deleted.

Lifecycle operations return `401` without authentication, `404` for missing or
other users' recipes, and `400` for invalid IDs or activation bodies.

The client offers Deactivate, Reactivate, and Permanently delete on owned recipe
detail pages. Deactivation and permanent deletion require confirmation.
Deactivated recipes are accessible through the Recipe status filter.

Deployment: apply the idempotent `add_recipe_activation` migration before
serving the updated API (`RUN_MIGRATIONS=true`, or `npm run migrate`).
Existing recipes default to active.

- GET /profile — Get current user profile (auth)

- POST /auth/login — Login endpoint (if present)

For full request/response shapes, generate OpenAPI from TypeScript types or expand this document per endpoint.

---

## Notes for integrators

- The cleaning contract should be stable: keys like `uniqueId`, `slug`, `servingInfo`, and `instructions.stepNumber` are expected by the server. If you change the cleaner's output shape, update the server and tests at the same time.
- Use `CLEAN_RECIPE_SERVICE_URL` to point the server at an externally hosted microservice. If unset, the server uses an internal cleaner implementation.
