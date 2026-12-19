package com.arcx.ctfplatform.auth.entity;

public enum RefreshTokenRevokeReason {
    ROTATED,
    LOGOUT,
    PASSWORD_CHANGE,
    ADMIN_RESET,
    REUSE_DETECTED,
    USER_BLOCKED
}
