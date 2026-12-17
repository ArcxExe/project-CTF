package com.arcx.ctfplatform.lottery.service;

import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.lottery.dto.AdminHistory.Filter;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;

import java.util.UUID;

final class HistorySearch {
    static PageRequest page(Filter filter) {
        int size = 100;
        var direction = Boolean.TRUE.equals(filter.oldest()) ? Sort.Direction.ASC : Sort.Direction.DESC;
        int index = filter.page() == null ? 0 : Math.clamp(filter.page(), 0, Integer.MAX_VALUE / size);
        return PageRequest.of(index, size, Sort.by(direction, "createdAt", "id"));
    }

    static <T> Specification<T> matching(Filter filter) {
        return (root, query, cb) -> {
            var result = cb.conjunction();
            if (filter.source() != null) result = cb.and(result, cb.equal(root.get("stakeSource"), filter.source()));
            if (filter.studentId() != null) result = cb.and(result, cb.equal(root.get("studentId"), filter.studentId()));
            if (filter.groupId() != null || Boolean.TRUE.equals(filter.ungrouped())) {
                var ids = query.subquery(UUID.class);
                var student = ids.from(Student.class);
                var group = student.get("academicGroup");
                ids.select(student.get("id")).where(filter.groupId() == null
                        ? cb.isNull(group) : cb.equal(group.get("id"), filter.groupId()));
                result = cb.and(result, root.get("studentId").in(ids));
            }
            return result;
        };
    }
}
