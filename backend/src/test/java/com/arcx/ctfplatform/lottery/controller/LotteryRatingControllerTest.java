package com.arcx.ctfplatform.lottery.controller;

import com.arcx.ctfplatform.common.exception.GlobalExceptionHandler;
import com.arcx.ctfplatform.common.time.TimeProvider;
import com.arcx.ctfplatform.lottery.dto.LotteryRatingGameFilter;
import com.arcx.ctfplatform.lottery.dto.LotteryRatingResponseDto;
import com.arcx.ctfplatform.lottery.dto.LotteryRatingRowDto;
import com.arcx.ctfplatform.lottery.service.LotteryRatingService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.time.Clock;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@ExtendWith(MockitoExtension.class)
class LotteryRatingControllerTest {

    @Mock
    private LotteryRatingService lotteryRatingService;

    private MockMvc mockMvc;

    @BeforeEach
    void setUp() {
        LotteryRatingController controller = new LotteryRatingController(lotteryRatingService);
        mockMvc = MockMvcBuilders.standaloneSetup(controller)
                .setControllerAdvice(new GlobalExceptionHandler(new TimeProvider(Clock.systemUTC())))
                .build();
    }

    @Test
    void studentEndpointDefaultsToAllAndParsesLowercaseFilter() throws Exception {
        UUID studentId = UUID.randomUUID();
        LotteryRatingRowDto row = new LotteryRatingRowDto(
                studentId, "Иванов Иван", "БИСТ-22-1",
                4, 2, 2, 0, 0, 3.0, 15.0, 0.0, 2.0, 20.0, 0.0,
                1, Map.of(5, 1)
        );
        when(lotteryRatingService.getRating(eq(LotteryRatingGameFilter.ALL), any()))
                .thenReturn(new LotteryRatingResponseDto(LotteryRatingGameFilter.ALL, studentId, List.of(row)));
        when(lotteryRatingService.getRating(eq(LotteryRatingGameFilter.BLACKJACK), any()))
                .thenReturn(new LotteryRatingResponseDto(LotteryRatingGameFilter.BLACKJACK, studentId, List.of()));

        mockMvc.perform(get("/api/lottery/rating"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.game").value("ALL"))
                .andExpect(jsonPath("$.currentStudentId").value(studentId.toString()))
                .andExpect(jsonPath("$.rows[0].studentName").value("Иванов Иван"))
                .andExpect(jsonPath("$.rows[0].examGradesWon").value(1));

        mockMvc.perform(get("/api/lottery/rating").param("game", "blackjack"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.game").value("BLACKJACK"))
                .andExpect(jsonPath("$.rows").isArray());
    }

    @Test
    void adminEndpointSupportsWheelFilterAndRejectsInvalidFilter() throws Exception {
        when(lotteryRatingService.getRating(eq(LotteryRatingGameFilter.WHEEL), any()))
                .thenReturn(new LotteryRatingResponseDto(LotteryRatingGameFilter.WHEEL, null, List.of()));

        mockMvc.perform(get("/api/admin/lottery/rating").param("game", "WHEEL"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.game").value("WHEEL"));

        mockMvc.perform(get("/api/admin/lottery/rating").param("game", "UNKNOWN"))
                .andExpect(status().isBadRequest());
    }
}
