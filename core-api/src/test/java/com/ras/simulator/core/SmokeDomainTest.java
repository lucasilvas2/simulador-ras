package com.ras.simulator.core;

import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.assertThat;

class SmokeDomainTest {
    @Test
    void java21IsActive() {
        assertThat(Runtime.version().feature()).isGreaterThanOrEqualTo(21);
    }
}