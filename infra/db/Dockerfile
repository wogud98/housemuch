# pgvector 공식 이미지에 PostGIS 확장을 추가한다. (ADR-0001: DB 하나로 공간 질의 + 벡터 검색)
# postgis/postgis 이미지는 arm64(Apple Silicon, AWS Graviton) 빌드가 없어서 반대 방향으로 조합한다.
FROM pgvector/pgvector:pg17

RUN apt-get update \
 && apt-get install -y --no-install-recommends postgresql-17-postgis-3 \
 && rm -rf /var/lib/apt/lists/*
