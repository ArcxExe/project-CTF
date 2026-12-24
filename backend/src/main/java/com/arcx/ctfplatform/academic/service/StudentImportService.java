package com.arcx.ctfplatform.academic.service;

import com.arcx.ctfplatform.academic.entity.AcademicFlow;
import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.academic.repository.AcademicFlowRepository;
import com.arcx.ctfplatform.academic.repository.AcademicGroupRepository;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.common.util.SimpleXlsxUtil;
import com.arcx.ctfplatform.students.service.lab.LabScoreService;
import com.arcx.ctfplatform.users.entity.User;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.Charset;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class StudentImportService {

    static final int MAX_STUDENT_CODE_LENGTH = 50;
    static final int MAX_NAME_LENGTH = 100;
    static final int MAX_TOKEN_LENGTH = 64;
    static final int MAX_GROUP_NAME_LENGTH = 50;
    static final int MAX_FLOW_NAME_LENGTH = 100;
    static final int MAX_CSV_ROWS = 10_000;

    private static final Charset WINDOWS_1251 = Charset.forName("windows-1251");

    private static final Set<String> SUMMARY_MARKERS = Set.of(
            "max", "макс", "максимум", "min", "мин", "итого", "всего", "среднее", "total", "average", "avg"
    );

    private static final Set<String> RECOGNIZED_HEADERS = Set.of(
            "фио студента", "фио", "студент", "ф.и.о.", "fullname", "full_name",
            "фамилия", "lastname", "last_name", "studentcode", "student_code", "шифр", "зачетка"
    );

    private static final Pattern LAB_HEADER_PATTERN = Pattern.compile("^(?:лр|лаб|lab)\\s*№?\\s*([1-8])$", Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
    private static final Pattern KT_HEADER_PATTERN = Pattern.compile("^(?:кт|kt)\\s*№?\\s*([1-4])$", Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);

    private final AcademicFlowRepository flowRepository;
    private final AcademicGroupRepository groupRepository;
    private final StudentRepository studentRepository;

    @Autowired(required = false)
    private LabScoreService labScoreService;

    public record ImportResultDto(
            int importedCount,
            int updatedCount,
            int labsImported,
            int ktImported,
            int skippedRows
    ) {}

    @Transactional
    public void parseAndImportStudents(InputStream csvStream, User currentUser) {
        parseAndImportStudents(csvStream, null, null, currentUser);
    }

    @Transactional
    public ImportResultDto parseAndImportStudents(
            InputStream inputStream,
            String filename,
            UUID targetGroupId,
            User currentUser
    ) {
        try {
            byte[] bytes = inputStream.readAllBytes();
            List<List<String>> rows;
            if (SimpleXlsxUtil.isXlsxFile(filename, bytes)) {
                rows = SimpleXlsxUtil.readSheet(new ByteArrayInputStream(bytes));
            } else {
                rows = readCsvRows(bytes);
            }
            return importRows(rows, targetGroupId, currentUser);
        } catch (IllegalArgumentException e) {
            throw e;
        } catch (Exception e) {
            throw new IllegalArgumentException("Failed to parse and import students spreadsheet: " + e.getMessage(), e);
        }
    }

    private List<List<String>> readCsvRows(byte[] bytes) throws IOException {
        String content = decodeCsvBytes(bytes);
        if (content.startsWith("\uFEFF")) {
            content = content.substring(1);
        }
        char delimiter = detectDelimiter(content);
        List<List<String>> rows = new ArrayList<>();
        List<String> currentRow = new ArrayList<>();
        StringBuilder currentCell = new StringBuilder();
        boolean inQuotes = false;

        for (int i = 0; i < content.length(); i++) {
            char ch = content.charAt(i);
            if (ch == '"') {
                if (inQuotes && i + 1 < content.length() && content.charAt(i + 1) == '"') {
                    currentCell.append('"');
                    i++;
                } else {
                    inQuotes = !inQuotes;
                }
            } else if (ch == delimiter && !inQuotes) {
                currentRow.add(clean(currentCell.toString()));
                currentCell.setLength(0);
            } else if ((ch == '\n' || ch == '\r') && !inQuotes) {
                if (ch == '\r' && i + 1 < content.length() && content.charAt(i + 1) == '\n') {
                    i++;
                }
                currentRow.add(clean(currentCell.toString()));
                currentCell.setLength(0);
                if (hasNonEmptyCell(currentRow)) {
                    if (rows.size() >= MAX_CSV_ROWS) {
                        throw new IllegalArgumentException("CSV file exceeds maximum allowed row count (" + MAX_CSV_ROWS + ")");
                    }
                    rows.add(currentRow);
                }
                currentRow = new ArrayList<>();
            } else {
                currentCell.append(ch);
            }
        }
        currentRow.add(clean(currentCell.toString()));
        if (hasNonEmptyCell(currentRow)) {
            if (rows.size() >= MAX_CSV_ROWS) {
                throw new IllegalArgumentException("CSV file exceeds maximum allowed row count (" + MAX_CSV_ROWS + ")");
            }
            rows.add(currentRow);
        }
        return rows;
    }

    private String decodeCsvBytes(byte[] bytes) {
        try {
            return StandardCharsets.UTF_8.newDecoder()
                    .onMalformedInput(CodingErrorAction.REPORT)
                    .onUnmappableCharacter(CodingErrorAction.REPORT)
                    .decode(ByteBuffer.wrap(bytes))
                    .toString();
        } catch (CharacterCodingException e) {
            return new String(bytes, WINDOWS_1251);
        }
    }

    private boolean hasNonEmptyCell(List<String> row) {
        for (String cell : row) {
            if (cell != null && !cell.trim().isEmpty()) {
                return true;
            }
        }
        return false;
    }

    /**
     * Inspects up to the first 10 non-empty physical lines (accounting for optional title/banner rows above the header)
     * and counts unquoted delimiters to pick the right separator (#60).
     */
    private char detectDelimiter(String content) {
        List<String> sampleLines = content.lines()
                .filter(l -> !l.trim().isEmpty())
                .limit(10)
                .toList();
        if (sampleLines.isEmpty()) {
            return ',';
        }

        char[] candidates = {'\t', ';', ','};
        char bestHeaderDelimiter = 0;
        int bestHeaderCols = 0;

        for (String line : sampleLines) {
            for (char candidate : candidates) {
                List<String> cells = splitSingleLineUnquoted(line, candidate);
                if (cells.size() > 1 && containsRecognizedHeader(cells) && cells.size() > bestHeaderCols) {
                    bestHeaderCols = cells.size();
                    bestHeaderDelimiter = candidate;
                }
            }
        }
        if (bestHeaderDelimiter != 0) {
            return bestHeaderDelimiter;
        }

        int maxTabs = 0;
        int maxSemicolons = 0;
        int maxCommas = 0;
        for (String line : sampleLines) {
            maxTabs = Math.max(maxTabs, countUnquotedChar(line, '\t'));
            maxSemicolons = Math.max(maxSemicolons, countUnquotedChar(line, ';'));
            maxCommas = Math.max(maxCommas, countUnquotedChar(line, ','));
        }

        if (maxTabs > maxCommas && maxTabs > maxSemicolons) {
            return '\t';
        }
        if (maxSemicolons > maxCommas) {
            return ';';
        }
        return ',';
    }

    private List<String> splitSingleLineUnquoted(String line, char delimiter) {
        List<String> cells = new ArrayList<>();
        StringBuilder current = new StringBuilder();
        boolean inQuotes = false;
        for (int i = 0; i < line.length(); i++) {
            char ch = line.charAt(i);
            if (ch == '"') {
                if (inQuotes && i + 1 < line.length() && line.charAt(i + 1) == '"') {
                    current.append('"');
                    i++;
                } else {
                    inQuotes = !inQuotes;
                }
            } else if (ch == delimiter && !inQuotes) {
                cells.add(clean(current.toString()));
                current.setLength(0);
            } else {
                current.append(ch);
            }
        }
        cells.add(clean(current.toString()));
        return cells;
    }

    private int countUnquotedChar(String line, char target) {
        int count = 0;
        boolean inQuotes = false;
        for (int i = 0; i < line.length(); i++) {
            char ch = line.charAt(i);
            if (ch == '"') {
                if (inQuotes && i + 1 < line.length() && line.charAt(i + 1) == '"') {
                    i++;
                } else {
                    inQuotes = !inQuotes;
                }
            } else if (ch == target && !inQuotes) {
                count++;
            }
        }
        return count;
    }

    private boolean containsRecognizedHeader(List<String> cells) {
        for (String cell : cells) {
            if (RECOGNIZED_HEADERS.contains(normalizeHeader(cell))) {
                return true;
            }
        }
        return false;
    }

    private ImportResultDto importRows(List<List<String>> rows, UUID targetGroupId, User currentUser) {
        if (rows == null || rows.isEmpty()) {
            return new ImportResultDto(0, 0, 0, 0, 0);
        }
        if (rows.size() > SimpleXlsxUtil.MAX_ROWS) {
            throw new IllegalArgumentException("Spreadsheet exceeds maximum allowed row count (" + SimpleXlsxUtil.MAX_ROWS + ")");
        }

        int headerRowIdx = findHeaderRowIndex(rows);
        ColumnMap colMap;
        int startDataRow;
        if (headerRowIdx >= 0) {
            colMap = mapHeaderRow(rows.get(headerRowIdx));
            startDataRow = headerRowIdx + 1;
        } else {
            // Legacy positional 6-column CSV: lastName, firstName, middleName, studentCode, groupName, flowName
            colMap = ColumnMap.legacyPositional();
            startDataRow = 0;
        }

        AcademicGroup defaultGroup = null;
        if (targetGroupId != null) {
            defaultGroup = groupRepository.findById(targetGroupId)
                    .orElseThrow(() -> new IllegalArgumentException("Group not found"));
        }

        int importedCount = 0;
        int updatedCount = 0;
        int labsImported = 0;
        int ktImported = 0;
        int skippedRows = 0;

        UUID creatorId = currentUser != null ? currentUser.getId() : null;
        Set<String> usedCodesInBatch = new HashSet<>();
        Map<UUID, List<Student>> groupStudentsCache = new HashMap<>();
        List<Student>[] globalStudentsCache = new List[]{null};
        Map<String, AcademicFlow> flowCache = new HashMap<>();
        Map<String, AcademicGroup> groupCache = new HashMap<>();

        if (labScoreService != null) {
            labScoreService.setSuppressBroadcast(true);
        }
        try {
            for (int r = startDataRow; r < rows.size(); r++) {
                int displayRow = r + 1;
                List<String> row = rows.get(r);
                if (isEmptyOrSummaryRow(row, colMap)) {
                    skippedRows++;
                    continue;
                }

                String lastName = "";
                String firstName = "";
                String middleName = "";

                if (colMap.fioCol >= 0) {
                    String fio = getCell(row, colMap.fioCol);
                    if (fio.isEmpty() || isSummaryMarker(fio)) {
                        skippedRows++;
                        continue;
                    }
                    String[] parts = fio.trim().split("\\s+");
                    if (parts.length == 1) {
                        lastName = parts[0];
                        firstName = "-";
                    } else if (parts.length == 2) {
                        lastName = parts[0];
                        firstName = parts[1];
                    } else {
                        lastName = parts[0];
                        firstName = parts[1];
                        StringBuilder mid = new StringBuilder();
                        for (int i = 2; i < parts.length; i++) {
                            if (!mid.isEmpty()) mid.append(" ");
                            mid.append(parts[i]);
                        }
                        middleName = mid.toString();
                    }
                } else {
                    lastName = getCell(row, colMap.lastNameCol);
                    firstName = getCell(row, colMap.firstNameCol);
                    middleName = getCell(row, colMap.middleNameCol);
                }

                if (lastName.isEmpty() || firstName.isEmpty() || isSummaryMarker(lastName) || isSummaryMarker(firstName)) {
                    skippedRows++;
                    continue;
                }

                validateMaxLength(lastName, MAX_NAME_LENGTH, "lastName", displayRow);
                validateMaxLength(firstName, MAX_NAME_LENGTH, "firstName", displayRow);
                validateMaxLength(middleName, MAX_NAME_LENGTH, "middleName", displayRow);

                String studentCode = getCell(row, colMap.studentCodeCol);
                if (studentCode != null && studentCode.length() > MAX_STUDENT_CODE_LENGTH) {
                    throw new IllegalArgumentException("Student code exceeds 50 characters at row " + displayRow + ": " + studentCode);
                }
                String groupName = getCell(row, colMap.groupNameCol);
                String flowName = getCell(row, colMap.flowNameCol);
                validateMaxLength(groupName, MAX_GROUP_NAME_LENGTH, "groupName", displayRow);
                validateMaxLength(flowName, MAX_FLOW_NAME_LENGTH, "flowName", displayRow);

                String tokenVal = getCell(row, colMap.tokenCol);
                validateMaxLength(tokenVal, MAX_TOKEN_LENGTH, "token", displayRow);

                AcademicGroup group = resolveGroup(groupName, flowName, defaultGroup, flowCache, groupCache);
                if (group == null) {
                    skippedRows++;
                    continue;
                }

                Integer pairNumber = parsePositiveInt(getCell(row, colMap.pairCol));

                Optional<Student> existingOpt = findExistingStudent(
                        studentCode,
                        lastName,
                        firstName,
                        middleName,
                        group.getId(),
                        displayRow,
                        groupStudentsCache,
                        globalStudentsCache
                );
                Student student;
                boolean isNew = false;

                if (existingOpt.isPresent()) {
                    student = existingOpt.get();
                    student.setLastName(lastName);
                    student.setFirstName(firstName);
                    student.setMiddleName(middleName.isEmpty() ? null : middleName);
                    student.setAcademicGroup(group);
                    if (pairNumber != null) {
                        student.setPairNumber(pairNumber);
                    }
                    if (student.getCreatedBy() == null && creatorId != null) {
                        student.setCreatedBy(creatorId);
                    }
                } else {
                    isNew = true;
                    String finalCode = (studentCode != null && !studentCode.isEmpty())
                            ? studentCode
                            : generateStudentCode(group.getName(), displayRow, usedCodesInBatch);
                    usedCodesInBatch.add(finalCode.toUpperCase(Locale.ROOT));
                    student = Student.builder()
                            .lastName(lastName)
                            .firstName(firstName)
                            .middleName(middleName.isEmpty() ? null : middleName)
                            .studentCode(finalCode)
                            .academicGroup(group)
                            .pairNumber(pairNumber)
                            .status(StudentStatus.ACTIVE)
                            .createdBy(creatorId)
                            .build();
                }

                if (colMap.tokenCol >= 0 && !tokenVal.isEmpty()) {
                    student.setTokenInfo(tokenVal);
                }

                if (colMap.examCol >= 0) {
                    Double examVal = parseDoubleOrNull(getCell(row, colMap.examCol));
                    if (examVal != null && !Double.isNaN(examVal) && !Double.isInfinite(examVal)) {
                        int roundedExam = (int) Math.round(examVal);
                        if (roundedExam >= 2 && roundedExam <= 5) {
                            student.setExamScore(roundedExam);
                        }
                    }
                }

                for (Map.Entry<Integer, Integer> ktEntry : colMap.ktCols.entrySet()) {
                    int ktNum = ktEntry.getKey();
                    String rawKt = getCell(row, ktEntry.getValue());
                    Double val = parseDoubleOrNull(rawKt);
                    if (val != null) {
                        double clamped = com.arcx.ctfplatform.tests.service.KtScoreCalculator.clampManualKt(val);
                        boolean manualSet = clamped > 0.0;
                        switch (ktNum) {
                            case 1 -> {
                                student.setKt1(clamped);
                                if (manualSet) student.setKt1ManualOverride(true);
                            }
                            case 2 -> {
                                student.setKt2(clamped);
                                if (manualSet) student.setKt2ManualOverride(true);
                            }
                            case 3 -> {
                                student.setKt3(clamped);
                                if (manualSet) student.setKt3ManualOverride(true);
                            }
                            case 4 -> {
                                student.setKt4(clamped);
                                if (manualSet) student.setKt4ManualOverride(true);
                            }
                        }
                        ktImported++;
                    }
                }

                student = studentRepository.save(student);
                if (isNew) {
                    importedCount++;
                    if (group.getId() != null) {
                        List<Student> cached = groupStudentsCache.get(group.getId());
                        if (cached != null) {
                            cached.add(student);
                        }
                    } else if (globalStudentsCache[0] != null) {
                        globalStudentsCache[0].add(student);
                    }
                } else {
                    updatedCount++;
                }

                if (labScoreService != null && !colMap.labCols.isEmpty() && student.getId() != null) {
                    for (Map.Entry<Integer, Integer> labEntry : colMap.labCols.entrySet()) {
                        int labNum = labEntry.getKey();
                        String rawLab = getCell(row, labEntry.getValue());
                        Double val = parseDoubleOrNull(rawLab);
                        if (val != null) {
                            LabScoreService.LabSpec spec = LabScoreService.getLabSpec(labNum);
                            double clamped = Math.max(0.0, Math.min(val, spec.maxTotal()));
                            boolean accepted = LabScoreService.isSummaryScoreAccepted(clamped, spec);
                            labScoreService.recordLab(
                                    student.getId(),
                                    labNum,
                                    clamped,
                                    accepted,
                                    com.arcx.ctfplatform.students.entity.lab.LabHistorySource.IMPORT,
                                    "Импорт ведомости"
                            );
                            labsImported++;
                        }
                    }
                }
            }
        } finally {
            if (labScoreService != null) {
                labScoreService.setSuppressBroadcast(false);
                if (importedCount > 0 || updatedCount > 0 || labsImported > 0 || ktImported > 0) {
                    labScoreService.broadcastAfterBulkUpdate();
                }
            }
        }

        return new ImportResultDto(importedCount, updatedCount, labsImported, ktImported, skippedRows);
    }

    private void validateMaxLength(String value, int maxLength, String fieldName, int rowNumber) {
        if (value != null && value.length() > maxLength) {
            throw new IllegalArgumentException(
                    "Row " + rowNumber + ": field '" + fieldName + "' exceeds maximum length of " + maxLength + " characters"
            );
        }
    }

    private Optional<Student> findExistingStudent(
            String studentCode,
            String lastName,
            String firstName,
            String middleName,
            UUID groupId,
            int rowNumber,
            Map<UUID, List<Student>> groupStudentsCache,
            List<Student>[] globalStudentsCache
    ) {
        if (studentCode != null && !studentCode.isEmpty()) {
            Optional<Student> byCode = studentRepository.findByStudentCode(studentCode)
                    .or(() -> studentRepository.findByStudentCodeIgnoreCase(studentCode));
            if (byCode.isPresent()) {
                Student existing = byCode.get();
                UUID existingGroupId = existing.getGroupId();
                if (existingGroupId != null && groupId != null && !existingGroupId.equals(groupId)) {
                    throw new IllegalArgumentException(
                            "Row " + rowNumber + ": studentCode '" + studentCode + "' already belongs to another group"
                    );
                }
                return Optional.of(existing);
            }
        }

        List<Student> candidates;
        if (groupId != null) {
            candidates = groupStudentsCache.computeIfAbsent(groupId, gid -> {
                List<Student> loaded = studentRepository.findByAcademicGroupId(gid);
                return loaded != null ? new ArrayList<>(loaded) : new ArrayList<>();
            });
        } else {
            if (globalStudentsCache[0] == null) {
                List<Student> loaded = studentRepository.findAll();
                globalStudentsCache[0] = loaded != null ? new ArrayList<>(loaded) : new ArrayList<>();
            }
            candidates = globalStudentsCache[0];
        }

        if (candidates.isEmpty()) {
            return Optional.empty();
        }
        for (Student s : candidates) {
            if (equalsIgnoreCaseTrim(s.getLastName(), lastName)
                    && equalsIgnoreCaseTrim(s.getFirstName(), firstName)
                    && equalsIgnoreCaseTrim(s.getMiddleName() != null ? s.getMiddleName() : "", middleName != null ? middleName : "")) {
                return Optional.of(s);
            }
        }
        return Optional.empty();
    }

    private boolean equalsIgnoreCaseTrim(String a, String b) {
        String sa = a != null ? a.trim() : "";
        String sb = b != null ? b.trim() : "";
        return sa.equalsIgnoreCase(sb);
    }

    private AcademicGroup resolveGroup(
            String groupName,
            String flowName,
            AcademicGroup defaultGroup,
            Map<String, AcademicFlow> flowCache,
            Map<String, AcademicGroup> groupCache
    ) {
        String academicYear = currentAcademicYear();
        if (groupName != null && !groupName.isEmpty()) {
            String groupKey = groupName.trim().toLowerCase(Locale.ROOT);
            AcademicGroup cachedGroup = groupCache.get(groupKey);
            if (cachedGroup != null) {
                return cachedGroup;
            }
            String effectiveFlowName = (flowName != null && !flowName.isEmpty()) ? flowName : "Основной поток";
            String flowKey = effectiveFlowName.trim().toLowerCase(Locale.ROOT);
            AcademicFlow flow = flowCache.computeIfAbsent(flowKey, k ->
                    flowRepository.findByName(effectiveFlowName)
                            .or(() -> flowRepository.findByNameIgnoreCase(effectiveFlowName))
                            .orElseGet(() -> flowRepository.save(
                                    AcademicFlow.builder()
                                            .name(effectiveFlowName)
                                            .academicYear(academicYear)
                                            .build()
                            ))
            );
            AcademicGroup resolved = groupRepository.findByName(groupName)
                    .or(() -> groupRepository.findByNameIgnoreCase(groupName))
                    .orElseGet(() -> groupRepository.save(
                            AcademicGroup.builder()
                                    .name(groupName)
                                    .academicFlow(flow)
                                    .build()
                    ));
            groupCache.put(groupKey, resolved);
            return resolved;
        }
        if (defaultGroup != null) {
            return defaultGroup;
        }
        String fallbackFlowName = "Основной поток";
        AcademicFlow fallbackFlow = flowCache.computeIfAbsent(fallbackFlowName.toLowerCase(Locale.ROOT), k ->
                flowRepository.findByName(fallbackFlowName)
                        .or(() -> flowRepository.findByNameIgnoreCase(fallbackFlowName))
                        .orElseGet(() -> flowRepository.save(
                                AcademicFlow.builder()
                                        .name(fallbackFlowName)
                                        .academicYear(academicYear)
                                        .build()
                        ))
        );
        String fallbackGroupName = "Общая группа";
        return groupCache.computeIfAbsent(fallbackGroupName.toLowerCase(Locale.ROOT), k ->
                groupRepository.findByName(fallbackGroupName)
                        .or(() -> groupRepository.findByNameIgnoreCase(fallbackGroupName))
                        .orElseGet(() -> groupRepository.save(
                                AcademicGroup.builder()
                                        .name(fallbackGroupName)
                                        .academicFlow(fallbackFlow)
                                        .build()
                        ))
        );
    }

    private String currentAcademicYear() {
        return com.arcx.ctfplatform.academic.util.AcademicYearUtil.current();
    }

    private String generateStudentCode(String groupName, int rowNum, Set<String> usedCodesInBatch) {
        String prefix = (groupName != null && !groupName.isBlank())
                ? groupName.replaceAll("[^\\p{L}\\p{N}]", "").toUpperCase(Locale.ROOT)
                : "STU";
        if (prefix.isEmpty()) {
            prefix = "STU";
        }
        for (int attempt = 0; attempt < 20; attempt++) {
            String suffix = "-" + rowNum + "-" + UUID.randomUUID().toString().substring(0, 6).toUpperCase(Locale.ROOT);
            int maxPrefixLen = Math.max(1, MAX_STUDENT_CODE_LENGTH - suffix.length());
            String boundedPrefix = prefix.length() > maxPrefixLen ? prefix.substring(0, maxPrefixLen) : prefix;
            String candidate = boundedPrefix + suffix;
            String key = candidate.toUpperCase(Locale.ROOT);
            if (!usedCodesInBatch.contains(key)
                    && studentRepository.findByStudentCode(candidate).isEmpty()
                    && studentRepository.findByStudentCodeIgnoreCase(candidate).isEmpty()) {
                return candidate;
            }
        }
        return "STU-" + UUID.randomUUID().toString().replace("-", "").substring(0, 12).toUpperCase(Locale.ROOT);
    }

    private int findHeaderRowIndex(List<List<String>> rows) {
        int limit = Math.min(rows.size(), 10);
        for (int i = 0; i < limit; i++) {
            List<String> row = rows.get(i);
            for (String cell : row) {
                String norm = normalizeHeader(cell);
                if (norm.equals("фио студента") || norm.equals("фио") || norm.equals("фамилия")
                        || norm.equals("lastname") || norm.equals("last_name")
                        || norm.equals("studentcode") || norm.equals("student_code")) {
                    return i;
                }
            }
        }
        return -1;
    }

    private ColumnMap mapHeaderRow(List<String> headerRow) {
        ColumnMap map = new ColumnMap();
        for (int c = 0; c < headerRow.size(); c++) {
            String raw = clean(headerRow.get(c));
            String norm = normalizeHeader(raw);
            if (norm.isEmpty()) {
                continue;
            }
            // Strictly ignore row index headers ("№ п/п", "п/п", "№") so they never collide with "пара"
            if (norm.equals("№ п/п") || norm.equals("п/п") || norm.equals("№") || norm.equals("n п/п") || norm.equals("номер")) {
                map.rowNumberCol = c;
                continue;
            }
            if (norm.equals("пара") || norm.equals("pair") || norm.equals("подгруппа") || norm.equals("pairnumber") || norm.equals("pair_number")) {
                map.pairCol = c;
                continue;
            }
            if (norm.equals("фио студента") || norm.equals("фио") || norm.equals("студент") || norm.equals("ф.и.о.")
                    || norm.equals("fullname") || norm.equals("full_name")) {
                map.fioCol = c;
                continue;
            }
            if (norm.equals("фамилия") || norm.equals("lastname") || norm.equals("last_name")) {
                map.lastNameCol = c;
                continue;
            }
            if (norm.equals("имя") || norm.equals("firstname") || norm.equals("first_name")) {
                map.firstNameCol = c;
                continue;
            }
            if (norm.equals("отчество") || norm.equals("middlename") || norm.equals("middle_name")) {
                map.middleNameCol = c;
                continue;
            }
            if (norm.equals("studentcode") || norm.equals("student_code") || norm.equals("код") || norm.equals("шифр") || norm.equals("зачетка")) {
                map.studentCodeCol = c;
                continue;
            }
            if (norm.equals("группа") || norm.equals("group") || norm.equals("groupname") || norm.equals("group_name")) {
                map.groupNameCol = c;
                continue;
            }
            if (norm.equals("поток") || norm.equals("flow") || norm.equals("flowname") || norm.equals("flow_name") || norm.equals("stream")) {
                map.flowNameCol = c;
                continue;
            }
            if (norm.equals("токен") || norm.equals("token") || norm.equals("token_info")) {
                map.tokenCol = c;
                continue;
            }
            if (norm.equals("экзамен") || norm.equals("exam") || norm.equals("examscore") || norm.equals("exam_score")) {
                map.examCol = c;
                continue;
            }
            Matcher labMatcher = LAB_HEADER_PATTERN.matcher(norm);
            if (labMatcher.matches()) {
                int labNum = Integer.parseInt(labMatcher.group(1));
                map.labCols.put(labNum, c);
                continue;
            }
            Matcher ktMatcher = KT_HEADER_PATTERN.matcher(norm);
            if (ktMatcher.matches()) {
                int ktNum = Integer.parseInt(ktMatcher.group(1));
                map.ktCols.put(ktNum, c);
            }
        }
        return map;
    }

    private boolean isEmptyOrSummaryRow(List<String> row, ColumnMap colMap) {
        if (row == null || row.isEmpty()) {
            return true;
        }
        boolean allBlank = true;
        for (int i = 0; i < row.size(); i++) {
            String cell = clean(row.get(i));
            if (!cell.isEmpty()) {
                allBlank = false;
            }
            if (i <= 3 && isSummaryMarker(cell)) {
                return true;
            }
        }
        if (allBlank) {
            return true;
        }
        if (colMap.fioCol >= 0 && isSummaryMarker(getCell(row, colMap.fioCol))) {
            return true;
        }
        if (colMap.lastNameCol >= 0 && isSummaryMarker(getCell(row, colMap.lastNameCol))) {
            return true;
        }
        return false;
    }

    private boolean isSummaryMarker(String val) {
        if (val == null) return false;
        String norm = val.trim().toLowerCase(Locale.ROOT);
        return SUMMARY_MARKERS.contains(norm);
    }

    private String normalizeHeader(String value) {
        if (value == null) return "";
        return clean(value).replaceAll("\\s+", " ").toLowerCase(Locale.ROOT);
    }

    private String getCell(List<String> row, int colIdx) {
        if (colIdx < 0 || row == null || colIdx >= row.size()) {
            return "";
        }
        return clean(row.get(colIdx));
    }

    private Integer parsePositiveInt(String val) {
        if (val == null || val.isBlank()) return null;
        try {
            double d = Double.parseDouble(val.trim().replace(',', '.'));
            int n = (int) Math.round(d);
            return n > 0 ? n : null;
        } catch (NumberFormatException e) {
            return null;
        }
    }

    private Double parseDoubleOrNull(String val) {
        if (val == null || val.isBlank()) return null;
        String trimmed = val.trim().replace(',', '.');
        if (trimmed.equals("-")) return null;
        try {
            double d = Double.parseDouble(trimmed);
            return Double.isFinite(d) ? d : null;
        } catch (NumberFormatException e) {
            return null;
        }
    }

    private String clean(String value) {
        if (value == null) {
            return "";
        }
        String trimmed = value.replace("\uFEFF", "").trim();
        if (trimmed.length() >= 2 && trimmed.startsWith("\"") && trimmed.endsWith("\"")) {
            trimmed = trimmed.substring(1, trimmed.length() - 1).trim();
        }
        return trimmed;
    }

    private static class ColumnMap {
        int rowNumberCol = -1;
        int pairCol = -1;
        int fioCol = -1;
        int lastNameCol = -1;
        int firstNameCol = -1;
        int middleNameCol = -1;
        int studentCodeCol = -1;
        int groupNameCol = -1;
        int flowNameCol = -1;
        int tokenCol = -1;
        int examCol = -1;
        Map<Integer, Integer> labCols = new HashMap<>();
        Map<Integer, Integer> ktCols = new HashMap<>();

        static ColumnMap legacyPositional() {
            ColumnMap m = new ColumnMap();
            m.lastNameCol = 0;
            m.firstNameCol = 1;
            m.middleNameCol = 2;
            m.studentCodeCol = 3;
            m.groupNameCol = 4;
            m.flowNameCol = 5;
            return m;
        }
    }
}
