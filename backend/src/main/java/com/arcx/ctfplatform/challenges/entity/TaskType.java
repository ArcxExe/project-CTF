package com.arcx.ctfplatform.challenges.entity;

public enum TaskType {
    FLAG,
    CHOICE,
    SEQUENCE,
    /**
     * Retained only for JPA compatibility with legacy database rows.
     * Student file uploads on CTF tasks have been disabled.
     */
    @Deprecated
    FILE_UPLOAD
}
