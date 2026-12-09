# Lab service (FastAPI). Runs on the lab server (KVM 4) and starts lab containers through a filtered Docker socket proxy.
FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 MISSION_DB=/data/mission.db
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir fastapi uvicorn docker pydantic httpx && useradd -u 10001 -m app && mkdir -p /data && chown app /data
COPY *.py ./
USER app
EXPOSE 8100
HEALTHCHECK --interval=30s --timeout=3s CMD python -c "import urllib.request;urllib.request.urlopen('http://127.0.0.1:8100/healthz')"
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8100", "--no-server-header", "--proxy-headers", "--forwarded-allow-ips", "*"]
