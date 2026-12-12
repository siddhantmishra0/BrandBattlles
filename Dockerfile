FROM node:24-bookworm-slim
WORKDIR /exercise
COPY package*.json ./
RUN npm ci
COPY src/ src/
COPY test/ test/
COPY tsconfig.json ./
CMD ["npm","test"]
