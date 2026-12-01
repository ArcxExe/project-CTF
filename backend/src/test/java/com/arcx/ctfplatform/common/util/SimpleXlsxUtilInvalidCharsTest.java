package com.arcx.ctfplatform.common.util;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.ByteArrayInputStream;
import java.util.List;

import org.junit.jupiter.api.Test;

class SimpleXlsxUtilInvalidCharsTest {

    @Test
    void stripsXmlIncompatibleControlCharacters() {
        assertThat(SimpleXlsxUtil.stripInvalidXmlChars("a\u000Bb\u000Cc\u0000d\uFFFEe\uFFFFf")).isEqualTo("abcdef");
        assertThat(SimpleXlsxUtil.stripInvalidXmlChars("tab\there\nnew\rline")).isEqualTo("tab\there\nnew\rline");
        assertThat(SimpleXlsxUtil.stripInvalidXmlChars("emoji \uD83D\uDE00 ok")).isEqualTo("emoji \uD83D\uDE00 ok");
    }

    @Test
    void generatedWorkbookWithControlCharsIsReadable() throws Exception {
        byte[] bytes = SimpleXlsxUtil.writeSheet(
                "Sheet1",
                List.of("Заголовок\u000B"),
                List.<List<Object>>of(List.<Object>of("значение\u000C с \u0001 мусором")));
        List<List<String>> parsed = SimpleXlsxUtil.readSheet(new ByteArrayInputStream(bytes));
        assertThat(parsed).hasSize(2);
        assertThat(parsed.get(1).get(0)).isEqualTo("значение с  мусором");
    }
}
