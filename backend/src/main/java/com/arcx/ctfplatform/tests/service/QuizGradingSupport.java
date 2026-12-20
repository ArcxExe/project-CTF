package com.arcx.ctfplatform.tests.service;

import com.arcx.ctfplatform.tests.entity.QuizOption;
import com.arcx.ctfplatform.tests.entity.QuizQuestion;

import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Objects;

final class QuizGradingSupport {

    record AutoGradeResult(Boolean isCorrect, double points) {
    }

    private QuizGradingSupport() {
    }

    static boolean isTextQuestion(QuizQuestion question) {
        return question != null && "TEXT".equalsIgnoreCase(question.getType());
    }

    static AutoGradeResult gradeQuestion(
            QuizQuestion q,
            List<QuizOption> qOptions,
            List<String> studentAnswer,
            boolean strictRadioLimit
    ) {
        if (q == null) {
            return new AutoGradeResult(false, 0.0);
        }
        if (isTextQuestion(q)) {
            return new AutoGradeResult(null, 0.0);
        }

        List<String> safeAnswer = studentAnswer != null ? studentAnswer : Collections.emptyList();
        double qPoints = q.getPoints() != null ? Math.max(0, q.getPoints()) : 0.0;
        List<QuizOption> sortedOptions = (qOptions == null ? Collections.<QuizOption>emptyList() : qOptions)
                .stream()
                .sorted(QuizService.CANONICAL_OPTION_COMPARATOR)
                .toList();

        if ("SEQUENCE".equalsIgnoreCase(q.getType())) {
            List<String> correctSequence = sortedOptions.stream()
                    .map(o -> o.getId().toString().toLowerCase(Locale.ROOT))
                    .toList();
            boolean correct = !correctSequence.isEmpty() && correctSequence.equals(safeAnswer);
            return new AutoGradeResult(correct, correct ? qPoints : 0.0);
        }

        if ("RADIO".equalsIgnoreCase(q.getType())) {
            if (strictRadioLimit && safeAnswer.size() > 1) {
                throw new IllegalArgumentException("Для вопроса с одиночным выбором можно выбрать не более одного варианта");
            }
            List<String> correctOptionIds = sortedOptions.stream()
                    .filter(QuizOption::isCorrect)
                    .map(o -> o.getId().toString().toLowerCase(Locale.ROOT))
                    .toList();
            boolean correct = correctOptionIds.size() == 1
                    && safeAnswer.size() == 1
                    && correctOptionIds.get(0).equals(safeAnswer.get(0));
            return new AutoGradeResult(correct, correct ? qPoints : 0.0);
        }

        List<String> correctOptionIds = sortedOptions.stream()
                .filter(QuizOption::isCorrect)
                .map(o -> o.getId().toString().toLowerCase(Locale.ROOT))
                .toList();
        boolean correct = !correctOptionIds.isEmpty()
                && new HashSet<>(correctOptionIds).equals(new HashSet<>(safeAnswer));
        return new AutoGradeResult(correct, correct ? qPoints : 0.0);
    }

    static List<String> normalizeAnswerForQuestion(QuizQuestion q, List<String> raw, boolean strictValidation) {
        if (raw == null || raw.isEmpty()) {
            return Collections.emptyList();
        }
        if (isTextQuestion(q)) {
            return raw.stream()
                    .filter(Objects::nonNull)
                    .map(String::trim)
                    .filter(s -> !s.isEmpty())
                    .findFirst()
                    .map(val -> {
                        if (val.length() > QuizService.MAX_TEXT_ANSWER_LENGTH) {
                            if (strictValidation) {
                                throw new IllegalArgumentException(
                                        "Текстовый ответ не может превышать " + QuizService.MAX_TEXT_ANSWER_LENGTH + " символов"
                                );
                            }
                            return List.of(val.substring(0, QuizService.MAX_TEXT_ANSWER_LENGTH));
                        }
                        return List.of(val);
                    })
                    .orElse(Collections.emptyList());
        }

        if (strictValidation && raw.size() > QuizService.MAX_OPTIONS_PER_ANSWER) {
            throw new IllegalArgumentException("Слишком много вариантов ответа для одного вопроса");
        }
        var stream = raw.stream()
                .filter(Objects::nonNull)
                .map(String::trim)
                .filter(s -> !s.isEmpty());
        if (!strictValidation) {
            stream = stream.limit(QuizService.MAX_OPTIONS_PER_ANSWER);
        }
        return stream
                .map(s -> s.toLowerCase(Locale.ROOT))
                .toList();
    }
}
