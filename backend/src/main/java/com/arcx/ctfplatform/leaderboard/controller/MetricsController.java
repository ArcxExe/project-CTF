package com.arcx.ctfplatform.leaderboard.controller;

import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.repository.AcademicGroupRepository;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.academic.service.StudentScoreCalculator;
import com.arcx.ctfplatform.leaderboard.service.LeaderboardService;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/metrics")
@RequiredArgsConstructor
public class MetricsController {

    private final LeaderboardService leaderboardService;
    private final StudentRepository studentRepository;

    @Autowired(required = false)
    private AcademicGroupRepository academicGroupRepository;

    public void setAcademicGroupRepository(AcademicGroupRepository academicGroupRepository) {
        this.academicGroupRepository = academicGroupRepository;
    }

    @GetMapping("/v2")
    @PreAuthorize("hasRole('INSTRUCTOR') or hasRole('ADMIN')")
    public ResponseEntity<String> exportV2Metrics() {
        List<LeaderboardService.LeaderboardEntry> leaderboard = leaderboardService.getLeaderboardSnapshot(null, null);
        List<Student> students = studentRepository.findAll();
        
        Map<UUID, Student> studentMap = students.stream()
                .collect(Collectors.toMap(Student::getId, s -> s, (a, b) -> a));

        Map<java.util.Optional<UUID>, List<LeaderboardService.LeaderboardEntry>> byGroup = leaderboard.stream()
                .filter(e -> studentMap.get(e.studentId()) != null)
                .collect(Collectors.groupingBy(
                        e -> java.util.Optional.ofNullable(studentMap.get(e.studentId()).getGroupId()),
                        java.util.LinkedHashMap::new,
                        Collectors.toList()
                ));

        Map<UUID, AcademicGroup> groupMap = academicGroupRepository != null
                ? academicGroupRepository.findAll().stream()
                        .collect(Collectors.toMap(AcademicGroup::getId, g -> g, (a, b) -> a))
                : Collections.emptyMap();

        StringBuilder csv = new StringBuilder("\uFEFFStudent_ID,Username,FullName,Group_ID,Group_Name,CTF_Score,Max_Group_Score,V2_Metric,L_Percent,K_Percent,C_Percent,S_Score,Grade\n");

        for (Map.Entry<java.util.Optional<UUID>, List<LeaderboardService.LeaderboardEntry>> entry : byGroup.entrySet()) {
            UUID groupId = entry.getKey().orElse(null);
            List<LeaderboardService.LeaderboardEntry> groupEntries = entry.getValue();

            int maxScore = groupId == null ? 0 : groupEntries.stream()
                    .filter(le -> {
                        Student st = studentMap.get(le.studentId());
                        return st != null && (st.getStatus() == null
                                || st.getStatus() == com.arcx.ctfplatform.academic.entity.StudentStatus.ACTIVE);
                    })
                    .mapToInt(LeaderboardService.LeaderboardEntry::ctfScore)
                    .max()
                    .orElse(0);

            for (LeaderboardService.LeaderboardEntry le : groupEntries) {
                Student st = studentMap.get(le.studentId());
                String username = escapeCsv(le.username() != null ? le.username() : "");
                String fio = escapeCsv(st != null ? st.getFullName().replace(",", " ") : "");
                String groupIdStr = groupId != null ? groupId.toString() : "NONE";
                String groupName = escapeCsv(le.groupName() != null ? le.groupName().replace(",", " ") : "Free Listeners");
                double studentCtfNorm = StudentScoreCalculator.sanitizeCtfNorm(
                        AcademicGroup.resolveStudentCtfNorm(st, groupMap)
                );
                double v2 = Math.max(0.0, Math.min(
                        le.ctfScore() / studentCtfNorm,
                        1.0
                ));
                int numericGrade = le.recommendedGrade() != null ? le.recommendedGrade() : 2;
                csv.append(String.format(Locale.ROOT, "%s,%s,%s,%s,%s,%d,%d,%.4f,%.2f,%.2f,%.2f,%.2f,%d\n",
                        le.studentId(), username, fio, groupIdStr, groupName, le.ctfScore(), maxScore, v2,
                        le.lPercent(), le.kPercent(), le.cPercent(), le.sScore(), numericGrade));
            }
        }

        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.parseMediaType("text/csv; charset=UTF-8"));
        headers.setContentDispositionFormData("attachment", "v2_metrics.csv");

        return ResponseEntity.ok()
                .headers(headers)
                .body(csv.toString());
    }

    private String escapeCsv(String val) {
        if (val == null || val.isEmpty()) return "";
        String sanitized = val;
        char first = sanitized.charAt(0);
        if (first == '=' || first == '+' || first == '-' || first == '@') {
            sanitized = "'" + sanitized;
        }
        if (sanitized.contains(",") || sanitized.contains("\"") || sanitized.contains("\n") || sanitized.contains("\r")) {
            return "\"" + sanitized.replace("\"", "\"\"") + "\"";
        }
        return sanitized;
    }
}
