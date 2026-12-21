package com.arcx.ctfplatform.academic.attendance.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.when;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InOrder;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import com.arcx.ctfplatform.academic.attendance.entity.AttendanceStatus;
import com.arcx.ctfplatform.academic.attendance.entity.SessionType;
import com.arcx.ctfplatform.academic.attendance.entity.StudentAttendance;
import com.arcx.ctfplatform.academic.attendance.repository.StudentAttendanceRepository;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.repository.StudentRepository;

@ExtendWith(MockitoExtension.class)
class AttendanceServiceBulkMarkGroupTest {

    @Mock
    private StudentRepository studentRepository;
    @Mock
    private StudentAttendanceRepository attendanceRepository;

    private AttendanceService attendanceService;

    @Test
    @DisplayName("bulkMarkGroup locks the group's student rows in id order before reading and inserting cells")
    void bulkMarkGroupLocksStudentsInDeterministicOrderBeforeReadingCells() {
        attendanceService = new AttendanceService(studentRepository, attendanceRepository);

        UUID groupId = UUID.randomUUID();
        UUID adminId = UUID.randomUUID();
        // The group query returns the students in reverse id order on purpose: the service
        // must still lock them in ascending id order to avoid deadlocks with updateCell().
        Student second = Student.builder()
                .id(UUID.fromString("00000000-0000-0000-0000-000000000002"))
                .studentCode("S-2").firstName("B").lastName("Two").build();
        Student first = Student.builder()
                .id(UUID.fromString("00000000-0000-0000-0000-000000000001"))
                .studentCode("S-1").firstName("A").lastName("One").build();

        when(studentRepository.findByAcademicGroupId(groupId)).thenReturn(List.of(second, first));
        when(studentRepository.findByIdWithLock(first.getId())).thenReturn(Optional.of(first));
        when(studentRepository.findByIdWithLock(second.getId())).thenReturn(Optional.of(second));
        when(attendanceRepository.findCells(anyCollection(), eq(SessionType.LECTURE), eq(1)))
                .thenReturn(List.of());
        when(attendanceRepository.findByStudentIdIn(anyCollection())).thenReturn(List.of());

        attendanceService.bulkMarkGroup(groupId, SessionType.LECTURE, 1, AttendanceStatus.PRESENT, adminId);

        InOrder order = inOrder(studentRepository, attendanceRepository);
        order.verify(studentRepository).findByAcademicGroupId(groupId);
        order.verify(studentRepository).findByIdWithLock(first.getId());
        order.verify(studentRepository).findByIdWithLock(second.getId());
        order.verify(attendanceRepository).findCells(anyCollection(), eq(SessionType.LECTURE), eq(1));
        @SuppressWarnings("unchecked")
        ArgumentCaptor<Collection<StudentAttendance>> saved = ArgumentCaptor.forClass(Collection.class);
        order.verify(attendanceRepository).saveAll(saved.capture());

        assertThat(saved.getValue())
                .hasSize(2)
                .allMatch(record -> record.getStatus() == AttendanceStatus.PRESENT)
                .extracting(StudentAttendance::getStudentId)
                .containsExactlyInAnyOrder(first.getId(), second.getId());
    }
}
