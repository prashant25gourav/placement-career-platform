# =============================================================================
# Multi-Stage Dockerfile for React + Vite Frontend
# =============================================================================
# Stage 1: Build the React static assets with Node 20
# Stage 2: Serve the compiled static assets with Nginx Alpine
# =============================================================================

# --- Stage 1: Build Environment ---
FROM node:20-alpine AS builder

WORKDIR /app

# Layer caching: install dependencies first
COPY package*.json ./
RUN npm ci

# Copy frontend source code & build configurations
COPY . .

# Inject backend HTTPS base URL at Vite build time
ARG VITE_API_BASE_URL=""
ENV VITE_API_BASE_URL=${VITE_API_BASE_URL}
RUN if [ -z "$VITE_API_BASE_URL" ]; then \
      echo "WARNING: VITE_API_BASE_URL build arg is empty; bundle will fall back to http://localhost:5000"; \
    fi && npm run build

# --- Stage 2: Production Web Server ---
FROM nginx:alpine

# Copy custom Nginx configuration with SPA routing and /healthz probe
COPY nginx.conf /etc/nginx/conf.d/default.conf

# Copy compiled static files from builder stage
COPY --from=builder /app/dist /usr/share/nginx/html

# Expose standard HTTP port
EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD wget -qO- http://127.0.0.1/healthz > /dev/null || exit 1

# Run Nginx in foreground
CMD ["nginx", "-g", "daemon off;"]
