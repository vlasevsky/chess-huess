package com.chesshuess.server.api;

import com.chesshuess.server.api.dto.ProfileDto;
import com.chesshuess.server.service.AuthService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/me")
public class MeController {

    private final AuthService auth;

    public MeController(AuthService auth) {
        this.auth = auth;
    }

    @GetMapping
    public ProfileDto me() {
        return ProfileDto.from(auth.currentUser(CurrentUser.require()));
    }
}
