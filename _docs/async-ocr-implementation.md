<!-- docs-status -->
> **Status: implemented locally, not provisioned or verified in Google Cloud.**

# Optional asynchronous OCR

OCR remains synchronous unless `OCR_ASYNC_ENABLED=true` is explicitly set on
the API. Pub/Sub availability no longer enables the old prototype. The async
path uploads private temporary objects, records a job in PostgreSQL, and
enqueues an OIDC-authenticated Cloud Task. A separate HTTP worker recognizes
and parses the images; the client polls the owner-only status endpoint.

Async images are for OCR only: they are not added to the gallery or saved as
recipe images. The existing synchronous gallery behavior is unchanged.

## Prerequisites before enabling

These are requirements, not resources created by this repository:

- Apply the normal server migration runner (`npm run migrate`, or
  `RUN_MIGRATIONS=true` at API startup) against the shared database. It creates
  `ocr_jobs` idempotently. The older `003_create_ocr_jobs_table.sql` is a
  historical standalone migration, not the current runner.
- Create a **private** Cloud Storage bucket with public access prevention and
  a lifecycle rule deleting objects after one day. The lifecycle rule is
  mandatory as a fallback for crashes, failed submissions and exhausted retries.
  Ensure the task queue's retry window is shorter than that retention period.
- Create a Cloud Tasks queue and a separate Cloud Run service with minimum
  instances zero, using the server image and command
  `node dist/workers/ocr-task-worker.js`. Set its request timeout to at least
  600 seconds. Size memory for up to ten 20 MB uploads per job in the Cloud Run
  in-memory filesystem and set concurrency accordingly. Keep the service
  private: do not grant unauthenticated access.
- Give the API identity permission to create tasks and temporary bucket objects,
  delete those objects, and use the task OIDC service account. Give the worker
  identity permission to read and delete temporary objects and access PostgreSQL.
  Grant Cloud Run Invoker on the worker only to the OIDC service account, and
  configure Cloud Tasks service-agent token permissions as required by Google
  Cloud. Use least privilege and verify all bindings before enabling.

Set these on the API:

```
OCR_ASYNC_ENABLED=true
OCR_TASKS_PROJECT=<project-id>
OCR_TASKS_LOCATION=<queue-region>
OCR_TASKS_QUEUE=<queue-name>
OCR_TEMP_BUCKET=<private-bucket-name>
OCR_TASKS_SERVICE_ACCOUNT=<task-invoker-service-account-email>
OCR_WORKER_URL=https://<worker-service-origin>
```

Set `OCR_TEMP_BUCKET`, `OCR_TASKS_SERVICE_ACCOUNT`, `OCR_WORKER_URL`, and the
normal PostgreSQL configuration on the worker. `OCR_WORKER_URL` must be the same
HTTPS service origin on both services; it is the task's OIDC audience. Cloud Run
IAM must protect the worker; the worker also validates the Google ID token,
audience, and service-account email.

## Operational behavior and limits

- The API returns `202` and a job ID; the client polls every 15 seconds for up
  to two minutes. Closing the modal stops polling, not the task. The current UI
  does not resume a pending job after closing or timing out; upload again.
- Successful and terminal OCR-failure attempts delete temporary objects.
  Storage or database errors return a retryable worker response. A PostgreSQL
  advisory lock prevents simultaneous deliveries of the same job from processing
  or deleting each other's input; terminal redeliveries retry cleanup.
- If enqueueing fails, the API reports an error instead of silently switching to
  synchronous OCR. As enqueue failure can be ambiguous, inputs for a created job
  are retained for a possibly accepted task or the lifecycle rule. A job may
  finish even if submission returned an error.
- If retries are exhausted or the worker crashes permanently, a job can remain
  pending or processing. Monitor queue failures and old jobs, and configure
  alerts/operational cleanup before enabling. The lifecycle rule eventually
  removes their images; it does not change database job status.
- Job text and results remain in PostgreSQL; temporary-image deletion is not
  deletion of job records. Establish a separate retention policy for those
  records if required.

Local tests mock Cloud Tasks, Cloud Storage and token verification; they do not
prove IAM, queue configuration or actual Cloud Run integration. Provisioning and
deployed end-to-end testing require separate approval.
