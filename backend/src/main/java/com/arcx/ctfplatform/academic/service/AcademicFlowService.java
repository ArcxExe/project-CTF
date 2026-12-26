package com.arcx.ctfplatform.academic.service;

import java.util.List;
import java.util.UUID;
import java.util.stream.Collectors;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import com.arcx.ctfplatform.academic.dto.AcademicFlowRequestDTO;
import com.arcx.ctfplatform.academic.dto.AcademicFlowResponseDTO;
import com.arcx.ctfplatform.academic.entity.AcademicFlow;
import com.arcx.ctfplatform.academic.repository.AcademicFlowRepository;
import com.arcx.ctfplatform.academic.repository.AcademicGroupRepository;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.academic.util.AcademicYearUtil;
import com.arcx.ctfplatform.common.storage.FileStorageService;
import com.arcx.ctfplatform.materials.repository.CourseMaterialRepository;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class AcademicFlowService {

    private final AcademicFlowRepository flowRepository;
    private final AcademicGroupRepository groupRepository;
    private final StudentRepository studentRepository;

    @Autowired(required = false)
    private CourseMaterialRepository courseMaterialRepository;

    @Autowired(required = false)
    private FileStorageService fileStorageService;

    @Transactional(readOnly = true)
    public List<AcademicFlowResponseDTO> getAllFlows() {
        return flowRepository.findAll().stream()
                .map(this::toResponseDTO)
                .collect(Collectors.toList());
    }

    @Transactional
    public AcademicFlowResponseDTO createFlow(AcademicFlowRequestDTO request) {
        String trimmedName = request.name().trim();
        if (flowRepository.findByName(trimmedName).isPresent()
                || flowRepository.findByNameIgnoreCase(trimmedName).isPresent()) {
            throw new IllegalArgumentException("Flow with this name already exists");
        }
        String academicYear = request.academicYear() == null || request.academicYear().isBlank()
                ? AcademicYearUtil.current()
                : request.academicYear().trim();
        if (!AcademicYearUtil.isValid(academicYear)) {
            throw new IllegalArgumentException("academicYear must have format YYYY/YYYY with consecutive years");
        }
        AcademicFlow flow = AcademicFlow.builder()
                .name(trimmedName)
                .academicYear(academicYear)
                .build();
        AcademicFlow saved = flowRepository.save(flow);
        return toResponseDTO(saved);
    }

    @Transactional
    public AcademicFlowResponseDTO updateFlow(UUID id, AcademicFlowRequestDTO request) {
        AcademicFlow flow = flowRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Academic flow not found"));
        String trimmedName = request.name().trim();
        flowRepository.findByName(trimmedName)
                .filter(existing -> !existing.getId().equals(id))
                .ifPresent(existing -> {
                    throw new IllegalArgumentException("Flow with this name already exists");
                });
        flowRepository.findByNameIgnoreCase(trimmedName)
                .filter(existing -> !existing.getId().equals(id))
                .ifPresent(existing -> {
                    throw new IllegalArgumentException("Flow with this name already exists");
                });
        flow.setName(trimmedName);
        if (request.academicYear() != null && !request.academicYear().isBlank()) {
            String academicYear = request.academicYear().trim();
            if (!AcademicYearUtil.isValid(academicYear)) {
                throw new IllegalArgumentException("academicYear must have format YYYY/YYYY with consecutive years");
            }
            flow.setAcademicYear(academicYear);
        }
        AcademicFlow saved = flowRepository.save(flow);
        return toResponseDTO(saved);
    }

    @Transactional
    public void deleteFlow(UUID id) {
        if (!flowRepository.existsById(id)) {
            throw new IllegalArgumentException("Academic flow not found");
        }
        List<String> materialPaths = (courseMaterialRepository != null && fileStorageService != null)
                ? courseMaterialRepository.findStoredPathsByFlowId(id)
                : List.of();
        List<com.arcx.ctfplatform.academic.entity.AcademicGroup> groups = groupRepository.findAllByAcademicFlowId(id);
        if (groups != null && !groups.isEmpty()) {
            for (com.arcx.ctfplatform.academic.entity.AcademicGroup group : groups) {
                group.setAcademicFlow(null);
            }
            groupRepository.saveAll(groups);
        }
        groupRepository.unlinkGroupsFromFlow(id);
        flowRepository.deleteById(id);
        deleteMaterialsAfterCommit(materialPaths);
    }

    private void deleteMaterialsAfterCommit(List<String> paths) {
        if (fileStorageService == null || paths == null || paths.isEmpty()) {
            return;
        }
        Runnable cleanup = () -> paths.forEach(fileStorageService::deleteMaterialQuietly);
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    cleanup.run();
                }
            });
        } else {
            cleanup.run();
        }
    }

    private AcademicFlowResponseDTO toResponseDTO(AcademicFlow flow) {
        long groupsCount = groupRepository.countByAcademicFlowId(flow.getId());
        long studentsCount = studentRepository.countByAcademicGroupAcademicFlowId(flow.getId());
        return new AcademicFlowResponseDTO(
                flow.getId(),
                flow.getName(),
                flow.getAcademicYear(),
                groupsCount,
                studentsCount,
                flow.getCreatedAt()
        );
    }
}
