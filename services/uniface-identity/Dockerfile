ARG UNIFACE_BASE_IMAGE=ponto-uniface-candidate:4.5.0-1c366b745295-v4
FROM ${UNIFACE_BASE_IMAGE}

COPY services/uniface-identity/identity.py /app/services/uniface/identity.py
COPY services/uniface-identity/identity_server.py /app/services/uniface/identity_server.py
COPY services/uniface-identity/inference.py /app/services/uniface/inference.py
COPY services/uniface/challenge.py /app/services/uniface/challenge.py
COPY services/uniface-identity/vectors.py /app/services/uniface/vectors.py
COPY services/uniface-identity/tests /app/tests/uniface_identity
# Fail the candidate build if its private HTTP or biometric contracts regress.
RUN python -m unittest discover -s /app/tests/uniface_identity

ENTRYPOINT ["python", "-m", "services.uniface.identity_server"]
