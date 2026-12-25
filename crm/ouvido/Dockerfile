# Ouvido do CRM. O modelo entra na imagem: ligar de novo não depende da internet. Só na rede interna, sem domínio.
FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*
COPY requisitos.txt .
RUN pip install --no-cache-dir -r requisitos.txt && HF_HUB_DISABLE_XET=1 python -c "from faster_whisper import download_model; download_model('large-v3-turbo', output_dir='/modelo')"
COPY ouvido.py .
ENV WHISPER_MODELO=/modelo OUVIDO_REDE=0.0.0.0 PORT=3500
USER nobody
CMD ["python", "-u", "ouvido.py"]
