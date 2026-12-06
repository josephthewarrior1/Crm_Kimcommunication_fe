const apiBaseUrl = process.env.API_BASE_URL || process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8085';
const ssoEnabled = process.env.NEXT_PUBLIC_TAGTOG_SSO_ENABLED === 'true';
const localDirectory = process.env.NODE_ENV === 'development' && process.env.NEXT_PUBLIC_TAGTOG_DIRECTORY_LOCAL === '1';

/** @type {import('next').NextConfig} */
const nextConfig = {
  ...(localDirectory && { allowedDevOrigins: ['127.0.0.1'] }),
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

