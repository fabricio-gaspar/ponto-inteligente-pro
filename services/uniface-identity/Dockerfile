FROM ponto-uniface-candidate:4.5.0-1c366b745295-v4

COPY identity.py /app/services/uniface/identity.py
COPY identity_server.py /app/services/uniface/identity_server.py
COPY inference.py /app/services/uniface/inference.py
COPY challenge.py /app/services/uniface/challenge.py
COPY vectors.py /app/services/uniface/vectors.py
COPY tests /app/tests/uniface_identity

ENTRYPOINT ["python", "-m", "services.uniface.identity_server"]
