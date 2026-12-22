# Сборка
FROM eclipse-temurin:21-jdk AS build
WORKDIR /src
COPY gradlew settings.gradle.kts build.gradle.kts ./
COPY gradle gradle
RUN ./gradlew --no-daemon dependencies > /dev/null
COPY src src
RUN ./gradlew --no-daemon bootJar -x test && cp build/libs/*.jar app.jar

# Stockfish 11 для ИИ-игроков (GPLv3), пакет Ubuntu без изменений. Новые версии сильнее, но с нейросетью занимают
# около 140 МБ памяти вместо 28, а у сервиса на Railway 512 на всё (CHE-200).
FROM ubuntu:20.04 AS stockfish
RUN apt-get update && apt-get install -y --no-install-recommends stockfish

# Запуск
FROM eclipse-temurin:21-jre
RUN apt-get update && apt-get install -y --no-install-recommends libstdc++6 && rm -rf /var/lib/apt/lists/*
COPY --from=stockfish /usr/games/stockfish /usr/games/stockfish
COPY --from=stockfish /usr/share/doc/stockfish /usr/share/doc/stockfish
# Программа запускается на этом образе; нет — сборка падает здесь, а не в партии.
RUN echo uci | /usr/games/stockfish | grep -q uciok
WORKDIR /app
RUN useradd --system app
USER app
COPY --from=build /src/app.jar app.jar
# Куча — половина памяти: остальное нужно самой Java (около 170 МБ) и Stockfish.
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=50"
ENV AI_ENGINE_PATH=/usr/games/stockfish
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "app.jar"]
