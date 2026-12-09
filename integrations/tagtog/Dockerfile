FROM node:22.23.4-alpine AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 NEXT_PUBLIC_TAGTOG_SSO_ENABLED=true
COPY package*.json ./
RUN npm ci
COPY . .
ARG TAGTOG_PORTAL_URL
ARG CRM_TAGTOG_CALLBACK_URL
ARG CRM_TAGTOG_SETTINGS_EMBED_ORIGIN
RUN npm run build && npm prune --omit=dev

FROM node:22.23.4-alpine
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 NEXT_PUBLIC_TAGTOG_SSO_ENABLED=true PORT=3000
COPY --from=build --chown=node:node /app/.next ./.next
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/public ./public
COPY --from=build /app/lib/server/crmSettingsEmbed.cjs ./lib/server/crmSettingsEmbed.cjs
COPY --from=build /app/package.json /app/next.config.js ./
USER node
EXPOSE 3000
CMD ["npm", "start"]
