FROM node:22-bookworm-slim AS frontend
WORKDIR /client
COPY client/package*.json ./
RUN npm ci --no-audit --no-fund
COPY client/ ./
RUN VITE_HOSTED=true npm run build

FROM ubuntu:24.04 AS guard
RUN apt-get update && apt-get install -y --no-install-recommends gcc libc6-dev libseccomp-dev linux-libc-dev libcap2-bin
COPY deploy/worker.c /worker.c
RUN gcc -O2 -Wall -Wextra -Werror -static -o /worker /worker.c -lseccomp

FROM eclipse-temurin:21-jdk-noble AS backend
RUN apt-get update && apt-get install -y --no-install-recommends unzip
WORKDIR /build/server
COPY server/pom.xml server/mvnw ./
COPY server/.mvn/ .mvn/
RUN ./mvnw -B -ntp -DskipTests compile
COPY server/src/main/ src/main/
COPY --from=frontend /client/dist/ ../client/dist/
RUN ./mvnw -B -ntp -Dmaven.test.skip=true package && unzip -q target/branchlens-*.jar 'BOOT-INF/*' -d /runtime
# Supply the pinned grammar libraries read-only. No runtime native extraction.
RUN mkdir /grammars && cd /grammars && for lib in /root/.m2/repository/io/github/bonede/*/*/*.jar; do jar xf "$lib" lib; done && \
    cp lib/$(uname -m)-linux-gnu-*.so . && rm -rf lib && mkdir lib && cp *.so lib/

FROM eclipse-temurin:21-jre-noble
WORKDIR /opt/branchlens
# The fixed guard can drop inherited group memberships before applying no_new_privs.
COPY --from=guard --chmod=0555 /worker ./worker
RUN --mount=type=bind,from=guard,source=/usr/sbin/setcap,target=/tmp/setcap /tmp/setcap cap_setgid=p ./worker
COPY --from=backend /grammars/ ./grammars/
COPY --from=backend /runtime/BOOT-INF/ ./
ENV BRANCHLENS_HOSTED=true MALLOC_ARENA_MAX=2
USER 10001:10001
EXPOSE 10000
ENTRYPOINT ["java","-Xms24m","-Xmx144m","-Xss512k","-XX:+UseSerialGC","-XX:ActiveProcessorCount=1","-XX:TieredStopAtLevel=1","-XX:MaxMetaspaceSize=96m","-XX:MaxDirectMemorySize=16m","-XX:ReservedCodeCacheSize=32m","-XX:+ExitOnOutOfMemoryError","-XX:-UsePerfData","-XX:+DisableAttachMechanism","-XX:-CreateCoredumpOnCrash","-XX:ErrorFile=/dev/null","-cp","classes:lib/*","com.branchlens.BranchLensApplication"]
