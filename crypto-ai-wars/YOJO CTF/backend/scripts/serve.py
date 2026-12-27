"""Run the API in several processes that share one port evenly.

`uvicorn --workers` lets every process take new connections from one queue, and under load one process ends up with
most of them (measured with 800 players: 408 s of work in one, 80 s in another). Here each process has its own queue
on the same port (SO_REUSEPORT) and Linux spreads the connections. A process that dies is started again.

Usage (the container's command):  python -m scripts.serve
"""
from __future__ import annotations

import os
import signal
import socket
import time

import uvicorn

HOST = os.environ.get("API_HOST", "0.0.0.0")
PORT = int(os.environ.get("API_PORT", "8000"))
WORKERS = int(os.environ.get("API_WORKERS", "4"))


def worker() -> None:
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEPORT, 1)
    sock.bind((HOST, PORT))
    # Longer than Traefik keeps an idle connection (90 s), so it never sends a request into one being closed.
    # Open scoreboard streams never end by themselves: do not wait for them when stopping.
    config = uvicorn.Config("app.main:app", timeout_keep_alive=120, timeout_graceful_shutdown=5)
    uvicorn.Server(config).run(sockets=[sock])


def main() -> None:
    children: set[int] = set()
    stopping = False

    def stop(*_: object) -> None:
        nonlocal stopping
        stopping = True
        for pid in children:
            try:
                os.kill(pid, signal.SIGTERM)
            except ProcessLookupError:
                pass

    def start() -> None:
        pid = os.fork()
        if pid == 0:
            signal.signal(signal.SIGTERM, signal.SIG_DFL)
            signal.signal(signal.SIGINT, signal.SIG_DFL)
            code = 1
            try:
                worker()
                code = 0
            finally:
                os._exit(code)
        children.add(pid)

    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    for _ in range(WORKERS):
        start()
    while children:
        pid, status = os.wait()
        children.discard(pid)
        if not stopping:
            print(f"[serve] API process {pid} ended ({status}); starting another", flush=True)
            time.sleep(1)
            if not stopping:
                start()


if __name__ == "__main__":
    main()
