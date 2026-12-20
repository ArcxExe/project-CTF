package com.arcx.ctfplatform.lottery.repository;

import com.arcx.ctfplatform.lottery.entity.RouletteConfig;
import org.springframework.data.jpa.repository.JpaRepository;

public interface RouletteConfigRepository extends JpaRepository<RouletteConfig, Short> {}