package com.chesshuess.server.api;

import com.chesshuess.server.api.dto.FriendDtos;
import com.chesshuess.server.service.ChallengeService;
import com.chesshuess.server.service.FriendService;
import io.swagger.v3.oas.annotations.Operation;
import jakarta.validation.Valid;
import java.util.UUID;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/me")
public class FriendController {

    private final FriendService friends;
    private final ChallengeService challenges;

    public FriendController(FriendService friends, ChallengeService challenges) {
        this.friends = friends;
        this.challenges = challenges;
    }

    @Operation(summary = "Друзья, заявки, блокировки и действующие вызовы")
    @GetMapping("/friends")
    public FriendDtos.FriendsState state() {
        return friends.state(CurrentUser.require());
    }

    @Operation(summary = "Заявка, ответ на неё, удаление из друзей, блокировка")
    @PostMapping("/friends/{playerId}")
    public FriendDtos.FriendsState act(@PathVariable UUID playerId,
                                       @Valid @RequestBody FriendDtos.FriendActionRequest req) {
        return friends.act(CurrentUser.require(), playerId, req.action());
    }

    @Operation(summary = "Вызвать друга на партию")
    @PostMapping("/challenges")
    public FriendDtos.ChallengeDto challenge(@Valid @RequestBody FriendDtos.CreateChallenge req) {
        return challenges.create(CurrentUser.require(), req);
    }

    @Operation(summary = "Принять, отклонить или отозвать вызов")
    @PostMapping("/challenges/{id}")
    public FriendDtos.ChallengeResult answer(@PathVariable UUID id,
                                             @Valid @RequestBody FriendDtos.ChallengeActionRequest req) {
        return challenges.act(CurrentUser.require(), id, req.action());
    }
}
