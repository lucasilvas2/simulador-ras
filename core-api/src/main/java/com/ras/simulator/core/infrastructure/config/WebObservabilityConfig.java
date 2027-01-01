package com.ras.simulator.core.infrastructure.config;

import com.ras.simulator.core.infrastructure.observability.RunMdcInterceptor;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/**
 * Configuração de interceptors de observabilidade para endpoints HTTP.
 */
@Configuration
public class WebObservabilityConfig implements WebMvcConfigurer {

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(new RunMdcInterceptor())
                .addPathPatterns("/api/**");
    }
}
