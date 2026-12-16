# ── Backend build ──
FROM node:22-alpine AS deps
WORKDIR /app
COPY backend/package.json ./
RUN npm install --omit=dev

FROM node:22-alpine AS build
WORKDIR /app
COPY backend/package.json backend/tsconfig.json ./
COPY backend/src ./src
RUN npm install && npx tsc -p tsconfig.json

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY backend/package.json ./
EXPOSE 4000
CMD ["node", "dist/index.js"]
