FROM node:24-bookworm-slim AS ui
WORKDIR /app/web
COPY web/package.json web/package-lock.json ./
RUN npm ci --no-fund --no-audit
COPY web ./
COPY engine/blood/peripherals.wasm ../engine/blood/peripherals.wasm
RUN npm run build

FROM python:3.12-slim-bookworm
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends libseccomp2 && apt-get clean
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY --chown=10001:10001 engine ./engine
COPY --chown=10001:10001 server.py ./
COPY --from=ui --chown=10001:10001 /app/web/dist ./web/dist
USER 10001:10001
ENV PYTHONDONTWRITEBYTECODE=1
EXPOSE 3000
CMD ["python", "-m", "uvicorn", "server:app", "--host", "0.0.0.0", "--port", "3000", "--no-access-log"]
