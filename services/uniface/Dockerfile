# Base layer only. Build services/uniface-identity on top before deployment.
# Build with: docker build -t ponto-uniface-candidate:4.5.0-1c366b745295-v4 services/uniface
# The wheel was checked against all 73 package files in UniFace git tag v4.5.0.
FROM python:3.12-slim-bookworm@sha256:44cf1793efa7c7a476bb0f2cff81443f4a072c90c1cb127e2924933daa3e8c64
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 UNIFACE_CACHE_DIR=/opt/uniface-models \
    OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1 OPENCV_IO_MAX_IMAGE_PIXELS=2000000
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends libgl1 libglib2.0-0 libgomp1
COPY requirements.lock /tmp/requirements.lock
RUN python -m pip install --no-cache-dir --no-deps -r /tmp/requirements.lock && \
    python -m pip download --no-cache-dir --no-deps --dest /tmp/uniface-wheel uniface==4.5.0 && \
    echo '8f13cb54f4a98cb74a0c93b8069fb6ec32bc8362da3fd349389b4468b0d7d8e9  /tmp/uniface-wheel/uniface-4.5.0-py3-none-any.whl' | sha256sum -c - && \
    python -m pip install --no-cache-dir --no-deps /tmp/uniface-wheel/uniface-4.5.0-py3-none-any.whl && \
    python -m pip check
# Download and verify exact source-registered hashes at build time, never at runtime.
RUN python -c "from uniface.model_store import download_models; from uniface.constants import RetinaFaceWeights, MiniFASNetWeights, AuraFaceWeights; download_models([RetinaFaceWeights.RESNET50, MiniFASNetWeights.V1SE, MiniFASNetWeights.V2, AuraFaceWeights.R100], max_workers=2)" && \
    chmod -R a+rX /opt/uniface-models
COPY __init__.py inference.py challenge.py server.py /app/services/uniface/
USER 10001:10001
EXPOSE 8080
ENTRYPOINT ["python", "-m", "services.uniface.server"]
