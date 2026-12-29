package com.arcx.ctfplatform.challenges.hints;

import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.challenges.repository.CtfTaskRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.simple.JdbcClient;

import java.time.Instant;
import java.util.List;
import java.util.NoSuchElementException;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class TaskHintServiceTest {

    @Mock
    private JdbcClient db;
    @Mock
    private JdbcClient.StatementSpec spec;
    @Mock
    private JdbcClient.MappedQuerySpec<AdminTaskHintResponse> adminQuerySpec;
    @Mock
    private JdbcClient.MappedQuerySpec<StudentTaskHintResponse> studentQuerySpec;
    @Mock
    private JdbcClient.MappedQuerySpec<Integer> intQuerySpec;
    @Mock
    private CtfTaskRepository ctfTaskRepository;
    @Mock
    private StudentRepository studentRepository;

    @InjectMocks
    private TaskHintService service;

    @Test
    void listAdminHintsThrowsWhenTaskMissing() {
        UUID taskId = UUID.randomUUID();
        when(ctfTaskRepository.existsById(taskId)).thenReturn(false);

        assertThatThrownBy(() -> service.listAdminHints(taskId))
                .isInstanceOf(NoSuchElementException.class)
                .hasMessageContaining("Задание не найдено");
    }

    @Test
    void createHintRejectsNegativePenalty() {
        UUID taskId = UUID.randomUUID();
        when(ctfTaskRepository.existsById(taskId)).thenReturn(true);

        var request = new AdminTaskHintRequest("Title", "Body", -5, 0);
        assertThatThrownBy(() -> service.createHint(taskId, request))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("отрицательным");
    }

    @Test
    void createHintReturnsCreatedDto() {
        UUID taskId = UUID.randomUUID();
        UUID hintId = UUID.randomUUID();
        Instant now = Instant.now();
        var expected = new AdminTaskHintResponse(hintId, taskId, 0, "Hint 1", "Look at headers", 15, now);

        when(ctfTaskRepository.existsById(taskId)).thenReturn(true);
        when(db.sql(anyString())).thenReturn(spec);
        when(spec.params(any(), any(), any(), any(), any())).thenReturn(spec);
        when(spec.query(AdminTaskHintResponse.class)).thenReturn(adminQuerySpec);
        when(adminQuerySpec.single()).thenReturn(expected);

        var result = service.createHint(taskId, new AdminTaskHintRequest("  Hint 1  ", "  Look at headers  ", 15, 0));
        assertThat(result).isEqualTo(expected);
    }

    @Test
    void listStudentHintsDelegatesToQueryWithStudentId() {
        UUID userId = UUID.randomUUID();
        UUID studentId = UUID.randomUUID();
        UUID taskId = UUID.randomUUID();
        UUID hintId = UUID.randomUUID();
        Student student = new Student();
        student.setId(studentId);

        var lockedHint = new StudentTaskHintResponse(hintId, taskId, 0, "Hint 1", 10, false, null, null);

        when(ctfTaskRepository.existsById(taskId)).thenReturn(true);
        when(studentRepository.findByUserId(userId)).thenReturn(Optional.of(student));
        when(db.sql(anyString())).thenReturn(spec);
        when(spec.param(anyString(), any())).thenReturn(spec);
        when(spec.query(any(RowMapper.class))).thenReturn(studentQuerySpec);
        when(studentQuerySpec.list()).thenReturn(List.of(lockedHint));

        var result = service.listStudentHints(userId, taskId);
        assertThat(result).hasSize(1);
        assertThat(result.getFirst().unlocked()).isFalse();
        assertThat(result.getFirst().body()).isNull();
    }

    @Test
    void getUnlockedPenaltySumReturnsZeroForNullArgs() {
        assertThat(service.getUnlockedPenaltySum(null, UUID.randomUUID())).isZero();
        assertThat(service.getUnlockedPenaltySum(UUID.randomUUID(), null)).isZero();
    }

    @Test
    void getUnlockedPenaltySumClampsNegativeToZero() {
        UUID studentId = UUID.randomUUID();
        UUID taskId = UUID.randomUUID();

        when(db.sql(anyString())).thenReturn(spec);
        when(spec.params(studentId, taskId)).thenReturn(spec);
        when(spec.query(Integer.class)).thenReturn(intQuerySpec);
        when(intQuerySpec.single()).thenReturn(25);

        assertThat(service.getUnlockedPenaltySum(studentId, taskId)).isEqualTo(25);
    }
}
