package com.chesshuess.server;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;

@SpringBootApplication
@ConfigurationPropertiesScan
public class ChessServerApplication {
    public static void main(String[] args) {
        SpringApplication.run(ChessServerApplication.class, args);
    }
}
