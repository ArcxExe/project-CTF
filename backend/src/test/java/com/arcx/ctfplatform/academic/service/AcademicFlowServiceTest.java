package com.arcx.ctfplatform.academic.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.arcx.ctfplatform.academic.dto.AcademicFlowRequestDTO;
import com.arcx.ctfplatform.academic.dto.AcademicFlowResponseDTO;
import com.arcx.ctfplatform.academic.entity.AcademicFlow;
import com.arcx.ctfplatform.academic.repository.AcademicFlowRepository;
import com.arcx.ctfplatform.academic.repository.AcademicGroupRepository;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class AcademicFlowServiceTest {

    @Mock
    private AcademicFlowRepository flowRepository;
    @Mock
    private AcademicGroupRepository groupRepository;
    @Mock
    private StudentRepository studentRepository;

    private AcademicFlowService flowService;

    @BeforeEach
    void setUp() {
        flowService = new AcademicFlowService(flowRepository, groupRepository, studentRepository);
    }

    @Test
    @DisplayName("Issue #30: createFlow rejects case-insensitive duplicate flow names")
    void createFlowRejectsCaseInsensitiveDuplicate() {
        AcademicFlow existing = AcademicFlow.builder()
                .id(UUID.randomUUID())
                .name("Поток 2025")
                .academicYear("2025/2026")
                .build();

        when(flowRepository.findByName("поток 2025")).thenReturn(Optional.empty());
        when(flowRepository.findByNameIgnoreCase("поток 2025")).thenReturn(Optional.of(existing));

        assertThatThrownBy(() -> flowService.createFlow(new AcademicFlowRequestDTO("  поток 2025  ")))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Flow with this name already exists");

        verify(flowRepository, never()).save(any());
    }

    @Test
    @DisplayName("Issue #30: createFlow trims and saves unique flow name")
    void createFlowSavesTrimmedUniqueName() {
        UUID flowId = UUID.randomUUID();
        when(flowRepository.findByName("Новый поток")).thenReturn(Optional.empty());
        when(flowRepository.findByNameIgnoreCase("Новый поток")).thenReturn(Optional.empty());
        when(flowRepository.save(any(AcademicFlow.class))).thenAnswer(inv -> {
            AcademicFlow f = inv.getArgument(0);
            f.setId(flowId);
            return f;
        });

        AcademicFlowResponseDTO result = flowService.createFlow(new AcademicFlowRequestDTO("  Новый поток  "));
        assertThat(result.id()).isEqualTo(flowId);
        assertThat(result.name()).isEqualTo("Новый поток");
    }

    @Test
    @DisplayName("Issue #141: createFlow uses the provided academicYear")
    void createFlowUsesProvidedAcademicYear() {
        when(flowRepository.findByName("Поток Y")).thenReturn(Optional.empty());
        when(flowRepository.findByNameIgnoreCase("Поток Y")).thenReturn(Optional.empty());
        when(flowRepository.save(any(AcademicFlow.class))).thenAnswer(inv -> inv.getArgument(0));

        AcademicFlowResponseDTO result = flowService.createFlow(new AcademicFlowRequestDTO("Поток Y", "2030/2031"));
        assertThat(result.academicYear()).isEqualTo("2030/2031");
    }

    @Test
    @DisplayName("Issue #141: createFlow defaults academicYear to the current one")
    void createFlowDefaultsToCurrentAcademicYear() {
        when(flowRepository.findByName("Поток Z")).thenReturn(Optional.empty());
        when(flowRepository.findByNameIgnoreCase("Поток Z")).thenReturn(Optional.empty());
        when(flowRepository.save(any(AcademicFlow.class))).thenAnswer(inv -> inv.getArgument(0));

        AcademicFlowResponseDTO result = flowService.createFlow(new AcademicFlowRequestDTO("Поток Z"));
        assertThat(result.academicYear())
                .isEqualTo(com.arcx.ctfplatform.academic.util.AcademicYearUtil.current());
    }

    @Test
    @DisplayName("Issue #141: createFlow rejects non-consecutive academic year")
    void createFlowRejectsInvalidAcademicYear() {
        when(flowRepository.findByName("Поток W")).thenReturn(Optional.empty());
        when(flowRepository.findByNameIgnoreCase("Поток W")).thenReturn(Optional.empty());

        assertThatThrownBy(() -> flowService.createFlow(new AcademicFlowRequestDTO("Поток W", "2030/2035")))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    @DisplayName("updateFlow renames flow and allows keeping its own name")
    void updateFlowRenamesAndAllowsSameName() {
        UUID flowId = UUID.randomUUID();
        AcademicFlow existing = AcademicFlow.builder()
                .id(flowId)
                .name("Старый поток")
                .academicYear("2025/2026")
                .build();

        when(flowRepository.findById(flowId)).thenReturn(Optional.of(existing));
        when(flowRepository.findByName("Старый поток")).thenReturn(Optional.of(existing));
        when(flowRepository.findByNameIgnoreCase("Старый поток")).thenReturn(Optional.of(existing));
        when(flowRepository.save(any(AcademicFlow.class))).thenAnswer(inv -> inv.getArgument(0));

        AcademicFlowResponseDTO sameName = flowService.updateFlow(flowId, new AcademicFlowRequestDTO("  Старый поток  ", "2026/2027"));
        assertThat(sameName.name()).isEqualTo("Старый поток");
        assertThat(sameName.academicYear()).isEqualTo("2026/2027");
    }

    @Test
    @DisplayName("updateFlow rejects duplicate name belonging to another flow")
    void updateFlowRejectsDuplicateOtherFlowName() {
        UUID flowId = UUID.randomUUID();
        AcademicFlow current = AcademicFlow.builder().id(flowId).name("Поток 1").academicYear("2025/2026").build();
        AcademicFlow other = AcademicFlow.builder().id(UUID.randomUUID()).name("Поток 2").academicYear("2025/2026").build();

        when(flowRepository.findById(flowId)).thenReturn(Optional.of(current));
        when(flowRepository.findByName("Поток 2")).thenReturn(Optional.of(other));

        assertThatThrownBy(() -> flowService.updateFlow(flowId, new AcademicFlowRequestDTO("Поток 2")))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Flow with this name already exists");
        verify(flowRepository, never()).save(any());
    }

    @Test
    @DisplayName("updateFlow throws when flow does not exist")
    void updateFlowThrowsWhenNotFound() {
        UUID missingId = UUID.randomUUID();
        when(flowRepository.findById(missingId)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> flowService.updateFlow(missingId, new AcademicFlowRequestDTO("Любое")))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Academic flow not found");
    }
}
