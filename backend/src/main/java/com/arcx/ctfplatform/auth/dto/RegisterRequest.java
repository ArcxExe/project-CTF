package com.arcx.ctfplatform.auth.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record RegisterRequest(
        @NotBlank @Email @Size(max = 150) String email,
        @NotBlank @Size(min = 8, max = 72) String password,
        @NotBlank @Size(max = 64) String studentCode,
        @Size(min = 3, max = 50)
        @Pattern(
                regexp = "^[a-zA-Z0-9_.-]+$",
                message = "Имя пользователя может содержать только латинские буквы, цифры и символы _ . -"
        )
        String username
) {
    public RegisterRequest(String email, String password, String studentCode) {
        this(email, password, studentCode, null);
    }
}
