package com.arcx.ctfplatform.leaderboard.controller;

import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.leaderboard.service.LeaderboardService;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.ResponseEntity;

import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class MetricsControllerTest {

    @Mock
    private LeaderboardService leaderboardService;

    @Mock
    private StudentRepository studentRepository;

    @Test
    @DisplayName("Issue #58: Max_Group_Score excludes OUT_OF_RATING/BLOCKED/DISQUALIFIED and V2_Metric aligns with MAX_CTF_SCORE=800")
    void testExportV2MetricsExcludesNonRatedFromMaxAndAlignsV2() {
        MetricsController controller = new MetricsController(leaderboardService, studentRepository);

        UUID groupId = UUID.randomUUID();
        AcademicGroup group = AcademicGroup.builder().id(groupId).name("БИСТ-22-1").build();

        UUID activeId = UUID.randomUUID();
        Student active = Student.builder()
                .id(activeId).firstName("Иван").lastName("Активный")
                .academicGroup(group).status(StudentStatus.ACTIVE).build();

        UUID oorId = UUID.randomUUID();
        Student outOfRating = Student.builder()
                .id(oorId).firstName("Олег").lastName("ВнеРейтинга")
                .academicGroup(group).status(StudentStatus.OUT_OF_RATING).build();

        when(studentRepository.findAll()).thenReturn(List.of(active, outOfRating));
        when(leaderboardService.getLeaderboardSnapshot(null, null)).thenReturn(List.of(
                new LeaderboardService.LeaderboardEntry(oorId, "oor", "БИСТ-22-1", 600, 6, 0.0, 0.0, 75.0, 18.75, null, false),
                new LeaderboardService.LeaderboardEntry(activeId, "ivan", "БИСТ-22-1", 250, 3, 80.0, 80.0, 31.25, 67.81, 3, true)
        ));

        ResponseEntity<String> resp = controller.exportV2Metrics();
        String csv = resp.getBody();
        assertThat(csv).isNotNull();
        // Max_Group_Score must be 250 (from ACTIVE student), NOT 600 (from OUT_OF_RATING), and V2_Metric = 250 / 800 = 0.3125
        assertThat(csv).contains(activeId + ",ivan,Активный Иван," + groupId + ",БИСТ-22-1,250,250,0.3125,80.00,80.00,31.25,67.81,3");
    }
}
