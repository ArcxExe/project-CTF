package com.arcx.ctfplatform.lottery.controller;

import com.arcx.ctfplatform.common.exception.GlobalExceptionHandler;
import com.arcx.ctfplatform.common.time.TimeProvider;
import com.arcx.ctfplatform.lottery.dto.AdminHistory;
import com.arcx.ctfplatform.lottery.dto.AdminLotteryStateDto;
import com.arcx.ctfplatform.lottery.dto.LotteryConfigDto;
import com.arcx.ctfplatform.lottery.dto.LotteryRewardDto;
import com.arcx.ctfplatform.lottery.dto.LotterySpinDto;
import com.arcx.ctfplatform.lottery.dto.LotterySpinResultDto;
import com.arcx.ctfplatform.lottery.dto.StudentLotteryBalancesDto;
import com.arcx.ctfplatform.lottery.dto.StudentLotteryStateDto;
import com.arcx.ctfplatform.lottery.entity.LotteryRewardType;
import com.arcx.ctfplatform.lottery.entity.LotterySpinStatus;
import com.arcx.ctfplatform.lottery.entity.LotteryStakeSource;
import com.arcx.ctfplatform.lottery.service.LotteryService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@ExtendWith(MockitoExtension.class)
class LotteryControllerTest {

    @Mock
    private LotteryService lotteryService;

    private MockMvc mockMvc;

    @BeforeEach
    void setUp() {
        AdminLotteryController adminController = new AdminLotteryController(lotteryService);
        LotteryController studentController = new LotteryController(lotteryService);
        mockMvc = MockMvcBuilders.standaloneSetup(adminController, studentController)
                .setControllerAdvice(new GlobalExceptionHandler(new TimeProvider(Clock.systemUTC())))
                .build();
    }

    @Test
    void getAdminStateReturnsConfigAndRewards() throws Exception {
        LotteryConfigDto cfg = new LotteryConfigDto(true, "Додеп", "Описание", true, 10, true, 2.0, true, 2.0, Instant.now());
        LotteryRewardDto reward = new LotteryRewardDto(UUID.randomUUID(), "+5 CTF", LotteryRewardType.ADD_CTF, 5.0, 10.0, 100.0, "#10b981", 0, true);
        when(lotteryService.getAdminState(AdminHistory.Filter.ALL))
                .thenReturn(new AdminLotteryStateDto(cfg, List.of(reward), List.of(), null));

        mockMvc.perform(get("/api/admin/lottery"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.config.enabled").value(true))
                .andExpect(jsonPath("$.config.title").value("Додеп"))
                .andExpect(jsonPath("$.rewards[0].probabilityPercent").value(100.0));
    }

    @Test
    void forwardsAdminHistoryFilters() throws Exception {
        var filter = new AdminHistory.Filter(UUID.randomUUID(), UUID.randomUUID(), null, LotteryStakeSource.KT, true, 1);
        when(lotteryService.getAdminState(filter)).thenReturn(new AdminLotteryStateDto(null, List.of(), List.of(),
                new AdminHistory(120, 100, List.of())));
        mockMvc.perform(get("/api/admin/lottery").param("studentId", filter.studentId().toString())
                        .param("groupId", filter.groupId().toString()).param("source", "KT")
                        .param("oldest", "true").param("page", "1"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.historyInfo.total").value(120));
    }

    @Test
    void toggleEnabledReturnsUpdatedConfig() throws Exception {
        LotteryConfigDto cfg = new LotteryConfigDto(false, "Додеп", null, true, 10, true, 2.0, true, 2.0, Instant.now());
        when(lotteryService.toggleEnabled(any(), any())).thenReturn(cfg);

        mockMvc.perform(patch("/api/admin/lottery/toggle")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"enabled\":false}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.enabled").value(false));
    }

    @Test
    void studentSpinAndApplyTargetReturnResult() throws Exception {
        UUID spinId = UUID.randomUUID();
        LotteryConfigDto cfg = new LotteryConfigDto(true, "Додеп", null, true, 10, true, 2.0, true, 2.0, Instant.now());
        StudentLotteryBalancesDto balances = new StudentLotteryBalancesDto(20, List.of(), List.of(), null);
        LotterySpinDto spin = new LotterySpinDto(
                spinId, UUID.randomUUID(), "Иванов Иван", "ГР-1",
                LotteryStakeSource.CTF, null, 10.0, 1.0, UUID.randomUUID(),
                "+3 к ЛР", LotteryRewardType.ADD_LAB, 3.0, "#3b82f6",
                LotterySpinStatus.PENDING_TARGET, null, null, null, null,
                3.0, List.of(),
                null, false, Instant.now(), null);
        StudentLotteryStateDto state = new StudentLotteryStateDto(cfg, List.of(), balances, spin, List.of(spin), Instant.now(), false);
        when(lotteryService.spin(any(), any())).thenReturn(new LotterySpinResultDto(spin, 0, state));
        when(lotteryService.applyPendingTarget(any(), eq(spinId), any())).thenReturn(new LotterySpinResultDto(spin, -1, state));

        mockMvc.perform(post("/api/lottery/spin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"stakeSource\":\"CTF\",\"stakeAmount\":10}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.rewardIndex").value(0))
                .andExpect(jsonPath("$.spin.status").value("PENDING_TARGET"));

        mockMvc.perform(post("/api/lottery/spins/" + spinId + "/apply")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"targetSlot\":1}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.spin.id").value(spinId.toString()));

        mockMvc.perform(post("/api/lottery/spins/" + spinId + "/apply")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"targetSource\":\"CTF\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.spin.id").value(spinId.toString()));
    }
}
