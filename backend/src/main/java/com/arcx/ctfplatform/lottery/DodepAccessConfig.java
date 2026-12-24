package com.arcx.ctfplatform.lottery;

import com.arcx.ctfplatform.lottery.service.DodepAccessService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.handler.MappedInterceptor;

@Configuration
public class DodepAccessConfig {
    @Bean
    MappedInterceptor dodepAccessInterceptor(DodepAccessService access) {
        String[] games = {"/api/lottery/**", "/api/poker/**"};
        return new MappedInterceptor(games, new HandlerInterceptor() {
            @Override
            public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
                if (!access.isEnabled() && request.isUserInRole("STUDENT")) {
                    response.setHeader("X-Dodep-Disabled", "true");
                    throw new AccessDeniedException("Преподаватель закрыл доступ к Додепу");
                }
                return true;
            }
        });
    }
}
