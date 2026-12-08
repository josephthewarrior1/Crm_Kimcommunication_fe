'use strict';

const CRM_SETTINGS_PATH = '/tagtog/settings';
const trustedCallbacks = new Map([
  ['http://127.0.0.1:19720', 'http://127.0.0.1:19743/api/tagtog/callback'],
  ['https://portal.tagtog.id', 'https://crm-staging.tagtog.id/api/tagtog/callback'],
]);

function getCrmSettingsEmbedOrigin(env = process.env) {
  const origin = env.CRM_TAGTOG_SETTINGS_EMBED_ORIGIN;
  const callback = trustedCallbacks.get(origin);
  return callback && env.TAGTOG_PORTAL_URL === origin && env.CRM_TAGTOG_CALLBACK_URL === callback &&
    env.NEXT_PUBLIC_TAGTOG_SSO_ENABLED === 'true' ? origin : null;
}

module.exports = { CRM_SETTINGS_PATH, getCrmSettingsEmbedOrigin };
