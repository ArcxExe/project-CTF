package com.arcx.ctfplatform.common.security;

import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.users.entity.Role;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.users.entity.UserStatus;
import com.arcx.ctfplatform.users.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.stereotype.Service;

import java.util.Locale;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class CustomUserDetailsService implements UserDetailsService {

    private final UserRepository userRepository;
    private final StudentRepository studentRepository;

    public UserDetails loadUserById(UUID userId) throws UsernameNotFoundException {
        if (userId == null) {
            throw new UsernameNotFoundException("User ID is null");
        }
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new UsernameNotFoundException("User not found: " + userId));
        validateActiveAccount(user);
        return user;
    }

    @Override
    public UserDetails loadUserByUsername(String username) throws UsernameNotFoundException {
        if (username == null || username.isBlank()) {
            throw new UsernameNotFoundException("Username is blank");
        }
        String normalized = username.trim().toLowerCase(Locale.ROOT);
        User user = (normalized.contains("@")
                ? userRepository.findByEmail(normalized)
                : userRepository.findByUsername(normalized).or(() -> userRepository.findByEmail(normalized)))
                .orElseThrow(() -> new UsernameNotFoundException("User not found: " + username));

        validateActiveAccount(user);
        return user;
    }

    private void validateActiveAccount(User user) {
        if (user.getStatus() == UserStatus.BLOCKED
                || !user.isEnabled()
                || !user.isAccountNonLocked()) {
            throw new UsernameNotFoundException("User is blocked: " + user.getId());
        }

        if (user.getRole() == Role.STUDENT) {
            studentRepository.findByUserId(user.getId()).ifPresent(student -> {
                if (student.getStatus() == StudentStatus.BLOCKED) {
                    throw new UsernameNotFoundException("Student is blocked");
                }
            });
        }
    }
}
