FROM python:3.12-slim
RUN useradd -u 101 -m lab
COPY socdash.py /app/socdash.py
COPY scenario_bruteforce.py /app/scenario_bruteforce.py
COPY server.py /app/server.py
WORKDIR /app
USER 101:101
EXPOSE 8080
HEALTHCHECK --interval=3s --timeout=6s --retries=20 CMD python3 -c "import urllib.request;urllib.request.urlopen('http://127.0.0.1:8080/healthz',timeout=2)" || exit 1
CMD ["python3","/app/server.py"]
