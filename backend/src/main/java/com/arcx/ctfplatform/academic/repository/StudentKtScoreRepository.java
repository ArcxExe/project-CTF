package com.arcx.ctfplatform.academic.repository;

import com.arcx.ctfplatform.academic.entity.StudentKtScore;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

@Repository
public interface StudentKtScoreRepository extends JpaRepository<StudentKtScore, UUID> {
    List<StudentKtScore> findAllByStudentId(UUID studentId);
    List<StudentKtScore> findAllByStudentIdIn(Collection<UUID> studentIds);
    Optional<StudentKtScore> findByStudentIdAndKtNumber(UUID studentId, int ktNumber);
    void deleteByStudentIdIn(Collection<UUID> studentIds);
}
