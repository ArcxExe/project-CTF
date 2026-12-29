package com.arcx.ctfplatform.academic.gradebook;

import tools.jackson.core.JacksonException;
import tools.jackson.core.JsonParser;
import tools.jackson.core.JsonToken;
import tools.jackson.databind.DeserializationContext;
import tools.jackson.databind.JavaType;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ValueDeserializer;
import tools.jackson.databind.annotation.JsonDeserialize;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;
import java.util.Map;

@JsonDeserialize(using = GradebookUpdateRequest.Deserializer.class)
public record GradebookUpdateRequest(
        @Min(0) Integer pairNumber,
        Map<Integer, Double> labScores,
        Map<Integer, Boolean> labAccepted,
        @DecimalMin("0.0") @DecimalMax("100.0") Double kt1,
        @DecimalMin("0.0") @DecimalMax("100.0") Double kt2,
        @DecimalMin("0.0") @DecimalMax("100.0") Double kt3,
        @DecimalMin("0.0") @DecimalMax("100.0") Double kt4,
        @Size(max = 64) String token,
        @Min(2) @Max(5) Integer examScore,
        Boolean clearExamScore,
        Map<Integer, Double> ktScores
) {

    public GradebookUpdateRequest(
            Integer pairNumber,
            Map<Integer, Double> labScores,
            Map<Integer, Boolean> labAccepted,
            Double kt1,
            Double kt2,
            Double kt3,
            Double kt4,
            String token,
            Integer examScore
    ) {
        this(pairNumber, labScores, labAccepted, kt1, kt2, kt3, kt4, token, examScore, null, null);
    }

    public GradebookUpdateRequest(
            Integer pairNumber,
            Map<Integer, Double> labScores,
            Map<Integer, Boolean> labAccepted,
            Double kt1,
            Double kt2,
            Double kt3,
            Double kt4,
            String token,
            Integer examScore,
            Boolean clearExamScore
    ) {
        this(pairNumber, labScores, labAccepted, kt1, kt2, kt3, kt4, token, examScore, clearExamScore, null);
    }

    static final class Deserializer extends ValueDeserializer<GradebookUpdateRequest> {
        @Override
        public GradebookUpdateRequest deserialize(JsonParser p, DeserializationContext ctxt) throws JacksonException {
            JsonNode node = ctxt.readTree(p);
            if (node == null || !node.isObject()) {
                ctxt.reportWrongTokenException(
                        GradebookUpdateRequest.class,
                        JsonToken.START_OBJECT,
                        "Expected JSON object"
                );
                return null;
            }

            Integer pairNumber = readField(node, "pairNumber", Integer.class, ctxt);
            Map<Integer, Double> labScores = readMapField(node, "labScores", Integer.class, Double.class, ctxt);
            Map<Integer, Boolean> labAccepted = readMapField(node, "labAccepted", Integer.class, Boolean.class, ctxt);
            Map<Integer, Double> ktScores = readMapField(node, "ktScores", Integer.class, Double.class, ctxt);
            Double kt1 = readField(node, "kt1", Double.class, ctxt);
            Double kt2 = readField(node, "kt2", Double.class, ctxt);
            Double kt3 = readField(node, "kt3", Double.class, ctxt);
            Double kt4 = readField(node, "kt4", Double.class, ctxt);
            String token = readField(node, "token", String.class, ctxt);
            Integer examScore = readField(node, "examScore", Integer.class, ctxt);
            Boolean clearExamScore = readField(node, "clearExamScore", Boolean.class, ctxt);

            if (clearExamScore == null && node.has("examScore") && node.get("examScore").isNull()) {
                clearExamScore = Boolean.TRUE;
            }

            return new GradebookUpdateRequest(
                    pairNumber,
                    labScores,
                    labAccepted,
                    kt1,
                    kt2,
                    kt3,
                    kt4,
                    token,
                    examScore,
                    clearExamScore,
                    ktScores
            );
        }

        private <T> T readField(JsonNode node, String fieldName, Class<T> type, DeserializationContext ctxt) {
            JsonNode field = node.get(fieldName);
            if (field == null || field.isNull()) {
                return null;
            }
            return ctxt.readTreeAsValue(field, type);
        }

        @SuppressWarnings("unchecked")
        private <K, V> Map<K, V> readMapField(
                JsonNode node,
                String fieldName,
                Class<K> keyType,
                Class<V> valueType,
                DeserializationContext ctxt
        ) {
            JsonNode field = node.get(fieldName);
            if (field == null || field.isNull()) {
                return null;
            }
            JavaType mapType = ctxt.getTypeFactory().constructMapType(Map.class, keyType, valueType);
            return (Map<K, V>) ctxt.readTreeAsValue(field, mapType);
        }
    }
}
