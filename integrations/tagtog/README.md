# TAGTOG CRM frontend

Set the existing clone's Compose build context to the repository root and its Dockerfile to `integrations/tagtog/Dockerfile`. Set `TAGTOG_PORTAL_URL`, `CRM_TAGTOG_CALLBACK_URL` and `CRM_TAGTOG_SETTINGS_EMBED_ORIGIN` as build arguments and runtime variables to embed settings in the registered Portal. Preserve the clone's runtime `API_BASE_URL`, SSO client and secrets. The image enables native TAGTOG SSO and serves the application on port 3000.

For each update run `git pull --ff-only` and `docker compose up -d --build <service>`. To build the image without starting it, run `docker build -f integrations/tagtog/Dockerfile -t crm-tagtog-web .`. Its build context includes only application source, frontend configuration and public assets.
