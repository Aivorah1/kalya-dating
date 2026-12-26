FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 python3-pil ffmpeg poppler-utils img2pdf fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/* \
    && install -d -o 1000 -g 1000 -m 0700 /run/kalya
COPY gateway.py /opt/gateway.py
USER 1000:1000
CMD ["python3","-I","-B","/opt/gateway.py"]
