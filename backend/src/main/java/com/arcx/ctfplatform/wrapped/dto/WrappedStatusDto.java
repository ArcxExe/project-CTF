package com.arcx.ctfplatform.wrapped.dto;

public record WrappedStatusDto(
        boolean available,
        boolean showBanner,
        String periodTitle,
        boolean telegramLinked
) {
}
