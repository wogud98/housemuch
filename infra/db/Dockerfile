# pgvector 공식 이미지에 PostGIS 확장을 추가한다. (ADR-0001: DB 하나로 공간 질의 + 벡터 검색)
# postgis/postgis 이미지는 arm64(Apple Silicon, AWS Graviton) 빌드가 없어서 반대 방향으로 조합한다.
FROM pgvector/pgvector:pg17

RUN apt-get update \
 && apt-get install -y --no-install-recommends postgresql-17-postgis-3 \
 && rm -rf /var/lib/apt/lists/*

# 빈 DB를 처음 만들 때 확장(postgis·vector)을 켠다. 로컬 compose는 같은 폴더를 마운트하고, 운영은 이미지에 넣어 둔다
COPY init/ /docker-entrypoint-initdb.d/
