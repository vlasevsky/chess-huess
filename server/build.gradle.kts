plugins {
    java
    id("org.springframework.boot") version "3.5.16"
    id("io.spring.dependency-management") version "1.1.7"
}

group = "com.chesshuess"
version = "0.1.0"

java {
    toolchain {
        languageVersion = JavaLanguageVersion.of(21)
    }
}

repositories {
    mavenCentral()
    // chesslib публикуется только на JitPack.
    maven("https://jitpack.io") {
        content { includeGroup("com.github.bhlangonijr") }
    }
}

dependencies {
    implementation("org.springframework.boot:spring-boot-starter-web")
    implementation("org.springframework.boot:spring-boot-starter-validation")
    implementation("org.springframework.boot:spring-boot-starter-security")
    implementation("org.springframework.boot:spring-boot-starter-oauth2-resource-server")
    implementation("org.springframework.boot:spring-boot-starter-data-jpa")
    implementation("org.springframework.boot:spring-boot-starter-actuator")
    implementation("org.springframework.boot:spring-boot-starter-websocket")
    implementation("com.github.bhlangonijr:chesslib:1.3.7")
    implementation("org.flywaydb:flyway-core")
    implementation("org.flywaydb:flyway-database-postgresql")
    implementation("org.springdoc:springdoc-openapi-starter-webmvc-ui:2.8.17")
    runtimeOnly("org.postgresql:postgresql")

    testImplementation("org.springframework.boot:spring-boot-starter-test")
    testImplementation("org.springframework.boot:spring-boot-testcontainers")
    testImplementation("org.springframework.security:spring-security-test")
    testImplementation("org.testcontainers:junit-jupiter")
    testImplementation("org.testcontainers:postgresql")
    testRuntimeOnly("org.junit.platform:junit-platform-launcher")
}

tasks.withType<Test> {
    useJUnitPlatform()
    // Причина падения видна прямо в логе CI, без скачивания отчёта.
    testLogging {
        exceptionFormat = org.gradle.api.tasks.testing.logging.TestExceptionFormat.FULL
    }
}

// Сила ИИ-игроков: ./gradlew calibrate -Pengine=/usr/games/stockfish -Pgames=200 (server/README.md).
tasks.register<JavaExec>("calibrate") {
    description = "Измеряет рейтинг настроек Stockfish из StockfishLevel"
    classpath = sourceSets["test"].runtimeClasspath
    mainClass = "com.chesshuess.server.ai.Calibration"
    jvmArgs("-Dstdout.encoding=UTF-8")
    args(providers.gradleProperty("engine").getOrElse("/usr/games/stockfish"),
        providers.gradleProperty("games").getOrElse("200"), providers.gradleProperty("levels").getOrElse(""))
}
