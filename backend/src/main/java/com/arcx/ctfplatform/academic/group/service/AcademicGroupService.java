package com.arcx.ctfplatform.academic.group.service;

import java.util.List;
import java.util.UUID;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import com.arcx.ctfplatform.academic.entity.AcademicFlow;
import com.arcx.ctfplatform.academic.group.dto.AcademicGroupRequestDTO;
import com.arcx.ctfplatform.academic.group.dto.AcademicGroupResponseDTO;
import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.repository.AcademicFlowRepository;
import com.arcx.ctfplatform.academic.repository.AcademicGroupRepository;
import com.arcx.ctfplatform.common.config.IMapping;
import com.arcx.ctfplatform.common.storage.FileStorageService;
import com.arcx.ctfplatform.materials.repository.CourseMaterialRepository;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class AcademicGroupService {

    private final AcademicGroupRepository repository;
    private final AcademicFlowRepository academicFlowRepository;
    private final IMapping<AcademicGroup, AcademicGroupResponseDTO> acMappingDTO;

    @Autowired(required = false)
    private CourseMaterialRepository courseMaterialRepository;

    @Autowired(required = false)
    private FileStorageService fileStorageService;

    @Transactional(readOnly = true)
    public List<AcademicGroupResponseDTO> getAllGroup() {
        List<AcademicGroup> listAcademic = repository.findAll();
        return acMappingDTO.mappingList(listAcademic);

    }

    @Transactional(readOnly = true)
    public AcademicGroupResponseDTO getGroupById(UUID id) {
        AcademicGroup group = repository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Группа не найдена"));

        return acMappingDTO.mapping(group);

    }

    @Transactional
    public AcademicGroupResponseDTO createGroup(AcademicGroupRequestDTO request) {
        String trimmedName = normalizeGroupName(request != null ? request.name() : null);
        if (repository.existsByName(trimmedName) || repository.existsByNameIgnoreCase(trimmedName)) {
            throw new IllegalArgumentException("Группа с таким названием уже существует");
        }

        AcademicGroup entity = new AcademicGroup();
        entity.setName(trimmedName);
        entity.setAcademicFlow(resolveAcademicFlow(request.streamId()));
        if (request.maxLabs() != null) {
            entity.setMaxLabs(request.maxLabs());
        }
        AcademicGroup response = repository.save(entity);

        return acMappingDTO.mapping(response);
    }

    @Transactional
    public AcademicGroupResponseDTO updateGroup(UUID id, AcademicGroupRequestDTO request) {

        AcademicGroup academicGroup = repository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Группа не найдена"));

        String trimmedName = normalizeGroupName(request != null ? request.name() : null);
        if (academicGroup.getName() == null || !academicGroup.getName().equalsIgnoreCase(trimmedName)) {
            if (repository.existsByName(trimmedName) || repository.existsByNameIgnoreCase(trimmedName)) {
                throw new IllegalArgumentException("Группа с таким названием уже существует");
            }
        }
        academicGroup.setName(trimmedName);

        academicGroup.setAcademicFlow(resolveAcademicFlow(request.streamId()));
        if (request.maxLabs() != null) {
            academicGroup.setMaxLabs(request.maxLabs());
        }
        repository.save(academicGroup);

        return acMappingDTO.mapping(academicGroup);

    }

    private String normalizeGroupName(String rawName) {
        if (rawName == null || rawName.isBlank()) {
            throw new IllegalArgumentException("Название группы не может быть пустым");
        }
        return rawName.trim();
    }

    private AcademicFlow resolveAcademicFlow(UUID streamId) {
        if (streamId == null) {
            return null;
        }
        return academicFlowRepository.findById(streamId)
                .orElseThrow(() -> new IllegalArgumentException("Academic flow not found"));
    }

    @Transactional
    public void deleteGroupById(UUID id) {
        List<String> materialPaths = (courseMaterialRepository != null && fileStorageService != null)
                ? courseMaterialRepository.findStoredPathsByGroupId(id)
                : List.of();
        repository.deleteById(id);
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
}
