FROM node:20-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends default-jdk-headless make && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build
EXPOSE 4010
CMD ["npm", "start"]
