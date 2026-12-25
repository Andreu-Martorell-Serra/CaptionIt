# syntax=docker/dockerfile:1
# Build multi-etapa del backend Java 25 + Spring Boot 4.2.1.
FROM maven:3.9-eclipse-temurin-25 AS build
WORKDIR /build

COPY pom.xml ./
RUN mvn -B -q dependency:go-offline

COPY src ./src
RUN mvn -B -q -DskipTests package

FROM eclipse-temurin:25-jre-noble
RUN groupadd --system --gid 10001 captionit \
    && useradd --system --uid 10001 --gid captionit --home-dir /app --shell /usr/sbin/nologin captionit
WORKDIR /app
COPY --from=build /build/target/captionit-api.jar /app/captionit-api.jar
USER 10001:10001
EXPOSE 8080
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=70", "-XX:+ExitOnOutOfMemoryError", "-jar", "/app/captionit-api.jar"]
