FROM node:26-alpine

WORKDIR /app

COPY package.json package-lock.json ./
COPY applications/api/package.json applications/api/package.json
COPY applications/dashboard/package.json applications/dashboard/package.json
COPY applications/simulator/package.json applications/simulator/package.json
COPY packages/shared/package.json packages/shared/package.json

RUN npm ci

COPY . .

RUN npm run build

EXPOSE 3000 5173
