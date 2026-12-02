package com.arcx.ctfplatform.users.dto;

import java.util.UUID;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import com.arcx.ctfplatform.academic.entity.StudentBindingRequestStatus;
import com.arcx.ctfplatform.academic.repository.StudentBindingRequestRepository;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.common.config.IMapping;
import com.arcx.ctfplatform.users.entity.Role;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.users.entity.UserStatus;

public record UserResponse(
        UUID id,
        String email,
        String username,
        String role,
        String status
) {
    @Component
    public static class Mapper implements IMapping<User, UserResponse> {

        private final StudentRepository studentRepository;
        private final StudentBindingRequestRepository bindingRequestRepository;

        public Mapper() {
            this(null, null);
        }

        @Autowired
        public Mapper(
                @Autowired(required = false) StudentRepository studentRepository,
                @Autowired(required = false) StudentBindingRequestRepository bindingRequestRepository
        ) {
            this.studentRepository = studentRepository;
            this.bindingRequestRepository = bindingRequestRepository;
        }

        @Override
        public UserResponse mapping(User from) {
            if (from == null) {
                return null;
            }
            String resolvedStatus = from.getStatus().name();
            if (from.getRole() == Role.STUDENT
                    && from.getStatus() == UserStatus.ACTIVE
                    && from.getId() != null
                    && studentRepository != null
                    && bindingRequestRepository != null
                    && studentRepository.findByUserId(from.getId()).isEmpty()
                    && bindingRequestRepository.existsByUserIdAndStatus(from.getId(), StudentBindingRequestStatus.PENDING)) {
                resolvedStatus = "PENDING_VERIFICATION";
            }
            return new UserResponse(
                    from.getId(),
                    from.getEmail(),
                    from.getUsername(),
                    from.getRole().name(),
                    resolvedStatus
            );
        }
    }
}
