package com.arcx.ctfplatform.academic.repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import com.arcx.ctfplatform.academic.entity.StudentBindingRequest;
import com.arcx.ctfplatform.academic.entity.StudentBindingRequestStatus;

@Repository
public interface StudentBindingRequestRepository extends JpaRepository<StudentBindingRequest, UUID> {

    Page<StudentBindingRequest> findByStatusOrderByCreatedAtDesc(StudentBindingRequestStatus status, Pageable pageable);

    List<StudentBindingRequest> findAllByStudentIdAndStatus(UUID studentId, StudentBindingRequestStatus status);

    Optional<StudentBindingRequest> findByUserId(UUID userId);

    boolean existsByUserIdAndStatus(UUID userId, StudentBindingRequestStatus status);

    boolean existsByStudentIdAndStatus(UUID studentId, StudentBindingRequestStatus status);

    long countByStatus(StudentBindingRequestStatus status);

    void deleteByStudentId(UUID studentId);
}
