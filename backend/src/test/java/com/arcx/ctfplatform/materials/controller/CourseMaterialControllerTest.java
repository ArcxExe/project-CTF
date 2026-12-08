package com.arcx.ctfplatform.materials.controller;

import com.arcx.ctfplatform.common.exception.GlobalExceptionHandler;
import com.arcx.ctfplatform.common.time.TimeProvider;
import com.arcx.ctfplatform.materials.dto.CourseMaterialResponse;
import com.arcx.ctfplatform.materials.dto.MaterialFileDownload;
import com.arcx.ctfplatform.materials.entity.MaterialCategory;
import com.arcx.ctfplatform.materials.entity.MaterialVisibilityScope;
import com.arcx.ctfplatform.materials.service.CourseMaterialService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.hamcrest.Matchers.containsString;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@ExtendWith(MockitoExtension.class)
class CourseMaterialControllerTest {

    @TempDir
    Path tempDir;

    @Mock
    private CourseMaterialService materialService;

    private MockMvc mockMvc;

    @BeforeEach
    void setUp() {
        CourseMaterialController publicController = new CourseMaterialController(materialService);
        AdminCourseMaterialController adminController = new AdminCourseMaterialController(materialService);
        mockMvc = MockMvcBuilders.standaloneSetup(publicController, adminController)
                .setControllerAdvice(new GlobalExceptionHandler(new TimeProvider(Clock.systemUTC())))
                .build();
    }

    @Test
    @DisplayName("GET /api/materials returns material list")
    void listMaterialsReturns200() throws Exception {
        UUID id = UUID.randomUUID();
        CourseMaterialResponse item = new CourseMaterialResponse(
                id, "Лекция 1", "Описание", MaterialCategory.LECTURE, MaterialVisibilityScope.ALL,
                null, null, null, null, true, "lecture1.pdf", "application/pdf", 512L,
                true, "PDF", Instant.now(), Instant.now()
        );
        when(materialService.listMaterials(any(), any(), any(), any(), any(), any(), any()))
                .thenReturn(List.of(item));

        mockMvc.perform(get("/api/materials").accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].id").value(id.toString()))
                .andExpect(jsonPath("$[0].title").value("Лекция 1"))
                .andExpect(jsonPath("$[0].viewable").value(true));
    }

    @Test
    @DisplayName("GET /api/materials/{id}/download returns attachment with UTF-8 Cyrillic filename and nosniff")
    void downloadMaterialReturnsAttachment() throws Exception {
        UUID id = UUID.randomUUID();
        Path file = tempDir.resolve("test.pptx");
        Files.write(file, new byte[]{1, 2, 3, 4});

        when(materialService.loadMaterialFileForUser(any(), eq(id)))
                .thenReturn(new MaterialFileDownload(
                        file,
                        "Лекция 1.pptx",
                        "application/vnd.openxmlformats-officedocument.presentationml.presentation",
                        4L,
                        false
                ));

        mockMvc.perform(get("/api/materials/{id}/download", id))
                .andExpect(status().isOk())
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(header().string(HttpHeaders.CONTENT_DISPOSITION, containsString("attachment")))
                .andExpect(header().string(HttpHeaders.CONTENT_DISPOSITION, containsString("UTF-8''")))
                .andExpect(header().string(HttpHeaders.CONTENT_TYPE, MediaType.APPLICATION_OCTET_STREAM_VALUE));
    }

    @Test
    @DisplayName("GET /api/materials/{id}/view returns inline for PDF and falls back to attachment for PPTX")
    void viewMaterialInlineOrFallback() throws Exception {
        UUID pdfId = UUID.randomUUID();
        Path pdfFile = tempDir.resolve("doc.pdf");
        Files.write(pdfFile, "%PDF-1.4".getBytes(StandardCharsets.UTF_8));

        when(materialService.loadMaterialFileForUser(any(), eq(pdfId)))
                .thenReturn(new MaterialFileDownload(pdfFile, "doc.pdf", "application/pdf", 8L, true));

        mockMvc.perform(get("/api/materials/{id}/view", pdfId))
                .andExpect(status().isOk())
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(header().string(HttpHeaders.CONTENT_DISPOSITION, containsString("inline")))
                .andExpect(header().string(HttpHeaders.CONTENT_TYPE, MediaType.APPLICATION_PDF_VALUE));

        UUID pptxId = UUID.randomUUID();
        Path pptxFile = tempDir.resolve("slides.pptx");
        Files.write(pptxFile, new byte[]{1, 2, 3});

        when(materialService.loadMaterialFileForUser(any(), eq(pptxId)))
                .thenReturn(new MaterialFileDownload(
                        pptxFile,
                        "slides.pptx",
                        "application/vnd.openxmlformats-officedocument.presentationml.presentation",
                        3L,
                        false
                ));

        mockMvc.perform(get("/api/materials/{id}/view", pptxId))
                .andExpect(status().isOk())
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(header().string(HttpHeaders.CONTENT_DISPOSITION, containsString("attachment")));
    }

    @Test
    @DisplayName("POST, PUT multipart, and DELETE /api/admin/materials succeed and localize errors")
    void adminCrudEndpoints() throws Exception {
        UUID id = UUID.randomUUID();
        CourseMaterialResponse dto = new CourseMaterialResponse(
                id, "Силлабус", null, MaterialCategory.COURSE_OVERVIEW, MaterialVisibilityScope.ALL,
                null, null, null, null, true, "syllabus.pdf", "application/pdf", 10L,
                true, "PDF", Instant.now(), Instant.now()
        );

        MockMultipartFile file = new MockMultipartFile(
                "file", "syllabus.pdf", "application/pdf", "%PDF-1.4".getBytes(StandardCharsets.UTF_8)
        );

        when(materialService.createMaterial(any(), any(), eq("Силлабус"), any(), any(), any(), any(), any(), any()))
                .thenReturn(dto);

        mockMvc.perform(multipart("/api/admin/materials")
                        .file(file)
                        .param("title", "Силлабус")
                        .param("category", "COURSE_OVERVIEW"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value(id.toString()));

        when(materialService.updateMaterial(any(), eq(id), any(), eq("Силлабус 2"), any(), any(), any(), any(), any(), any()))
                .thenReturn(dto);

        mockMvc.perform(MockMvcRequestBuilders.multipart("/api/admin/materials/{id}", id)
                        .file(file)
                        .param("title", "Силлабус 2")
                        .with(request -> {
                            request.setMethod("PUT");
                            return request;
                        }))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(id.toString()));

        doNothing().when(materialService).deleteMaterial(any(), eq(id));
        mockMvc.perform(delete("/api/admin/materials/{id}", id))
                .andExpect(status().isNoContent());

        when(materialService.createMaterial(any(), any(), eq("bad"), any(), any(), any(), any(), any(), any()))
                .thenThrow(new IllegalArgumentException("Unsupported material file extension"));

        mockMvc.perform(multipart("/api/admin/materials")
                        .file(file)
                        .param("title", "bad"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Недопустимый формат файла материала"));
    }
}
