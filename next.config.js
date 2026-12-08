const { CRM_SETTINGS_PATH, getCrmSettingsEmbedOrigin } = require('./lib/server/crmSettingsEmbed.cjs');

const apiBaseUrl = process.env.API_BASE_URL || process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8085';
const ssoEnabled = process.env.NEXT_PUBLIC_TAGTOG_SSO_ENABLED === 'true';
const localDirectory = process.env.NODE_ENV === 'development' && process.env.NEXT_PUBLIC_TAGTOG_DIRECTORY_LOCAL === '1';

// The loopback Docker bridge serves HTTP, and the React debug channel requires WebSocket forwarding.
const localEmbeddedDev = process.env.NODE_ENV === 'development' && getCrmSettingsEmbedOrigin()?.startsWith('http://');

/** @type {import('next').NextConfig} */
const nextConfig = {
  ...(localDirectory && { allowedDevOrigins: ['127.0.0.1'] }),
  ...(localEmbeddedDev && { experimental: { reactDebugChannel: false } }),
  async headers() {
    const parent = getCrmSettingsEmbedOrigin() || "'none'";
    return [{
      source: CRM_SETTINGS_PATH,
      headers: [
        { key: 'Content-Security-Policy', value: 'frame-ancestors ' + parent },
        { key: 'Cache-Control', value: 'private, no-store' },
      ],
    }];
  },
  images: {
    remotePatterns: [{ hostname: 'localhost' }],
  },
  async rewrites() {
    if (ssoEnabled) return [];
    return [
      {
        source: '/api/:path*',
        destination: `${apiBaseUrl}/api/:path*`,
      },
    ];
  },
  webpack: (config) => {
    config.resolve = config.resolve || {};
    config.resolve.alias = {
      ...(config.resolve.alias || {}),
      sharp: false,
    };

    return config;
  },
}

module.exports = nextConfig

