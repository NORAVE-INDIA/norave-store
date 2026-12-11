# Base images come from Google's Docker Hub mirror and the builder's built in Dockerfile syntax, so a release never waits on Docker Hub (its sign in timed out a staging deploy on 12 Dec 2026).
# API image: static Go binaries on distroless, running as a non root user.

# The build stage runs on the builder's own chip and cross compiles for the target (CGO is off, so Go
# needs no emulation): on the team Mac this compiles at full speed instead of through Rosetta.
FROM --platform=$BUILDPLATFORM mirror.gcr.io/library/golang:1.26-bookworm AS build
ARG TARGETOS TARGETARCH
WORKDIR /src
COPY go.mod go.sum ./
# Plain layers, not cache mounts: GitHub's runner starts empty and keeps only saved layers between
# runs, so the modules and the compiled standard library are reused instead of fetched and built again.
RUN go mod download
RUN CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH go build -trimpath std
COPY . .
ARG VERSION=dev
RUN CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH go build -trimpath -ldflags="-s -w -X main.version=${VERSION}" -o /out/api ./cmd/api && \
    CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH go build -trimpath -ldflags="-s -w" -o /out/migrate ./cmd/migrate && \
    CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH go build -trimpath -ldflags="-s -w" -o /out/worker ./cmd/worker

FROM gcr.io/distroless/static-debian12:nonroot
WORKDIR /app
COPY --from=build /out/ /app/
# Safe defaults: production mode refuses to start without a database and
# origin secret, so a missing setting fails loudly instead of opening up.
ENV APP_ENV=production LOG_FORMAT=json PORT=8080
USER nonroot:nonroot
EXPOSE 8080
ENTRYPOINT ["/app/api"]
