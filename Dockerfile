# syntax=docker/dockerfile:1
FROM oven/bun:1.5.0@sha256:01967713f1169462f5d7a800801b3371a1061262bb44b9425a9049cee5d8eed8 AS build
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --ignore-scripts
COPY . .
RUN bun run build

FROM gcr.io/distroless/base-debian13:nonroot@sha256:90ec1ffea069bc956aefca8e868eaf22db7126950e25fc63913c07a5c518ec75
WORKDIR /app
COPY --from=build /app/dist/server ./
USER 65532:65532
ENV NODE_ENV=production PORT=8080
EXPOSE 8080
ENTRYPOINT ["/app/server"]
