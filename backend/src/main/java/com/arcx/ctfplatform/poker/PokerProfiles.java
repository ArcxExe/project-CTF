package com.arcx.ctfplatform.poker;

import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;

import javax.imageio.ImageIO;
import javax.imageio.stream.MemoryCacheImageInputStream;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.*;

@Service
@RequiredArgsConstructor
class PokerProfiles {
    private final NamedParameterJdbcTemplate db;

    record Edit(@Size(max = 24) String nickname, @Size(max = 65536) byte[] avatar) {}
    record Stats(long wins, long losses, long ties, long chipsWon, long chipsLost) {}
    record Profile(String ctfName, String nickname, byte[] avatar, Stats stats) {
        String displayName() { return nickname == null ? ctfName : nickname; }
    }
    record PublicProfile(byte[] avatar, Stats stats) {}

    // The client crops to a small square. Check dimensions before decoding and strip metadata.
    private byte[] photo(byte[] bytes) {
        if (bytes == null) return null;
        if (bytes.length <= 65536) {
            var readers = ImageIO.getImageReadersByFormatName("JPEG");
            if (!readers.hasNext()) throw new IllegalStateException("Обработчик изображений недоступен");
            var reader = readers.next();
            try (var in = new MemoryCacheImageInputStream(new ByteArrayInputStream(bytes))) {
                reader.setInput(in, true, true);
                if (reader.getWidth(0) == 160 && reader.getHeight(0) == 160) {
                    var out = new ByteArrayOutputStream();
                    if (ImageIO.write(reader.read(0), "jpg", out) && out.size() <= 65536) return out.toByteArray();
                }
            } catch (IOException | RuntimeException ignored) {
                // Invalid or incomplete JPEG.
            } finally {
                reader.dispose();
            }
        }
        throw new IllegalArgumentException("Не удалось прочитать аватар. Выберите другое изображение");
    }

    void save(UUID id, Edit edit) {
        String name = edit.nickname == null ? "" : edit.nickname.strip();
        if (!name.isEmpty() && !name.matches("[\\p{L}\\p{N}][\\p{L}\\p{N} ._-]{0,23}"))
            throw new IllegalArgumentException("Начните ник с буквы или цифры. Допустимы пробел, точка, дефис и подчёркивание");
        var fields = new org.springframework.jdbc.core.namedparam.MapSqlParameterSource()
                .addValue("id", id).addValue("name", name).addValue("avatar", photo(edit.avatar), java.sql.Types.BINARY);
        db.update("""
                insert into poker_profiles(student_id,nickname,avatar) values (:id,nullif(:name,''),:avatar)
                on conflict(student_id) do update set nickname=excluded.nickname,avatar=excluded.avatar
                """, fields);
    }

    Map<UUID, Profile> find(List<UUID> ids) {
        Map<UUID, Profile> profiles = new HashMap<>();
        db.query("""
                select s.id,u.username,p.nickname,p.avatar,
                    count(*) filter (where l.delta > 0),count(*) filter (where l.delta < 0),
                    count(*) filter (where l.delta = 0),
                    coalesce(sum(l.delta) filter (where l.delta > 0),0),
                    coalesce(-sum(l.delta) filter (where l.delta < 0),0)
                from students s join users u on u.id=s.user_id
                left join poker_profiles p on p.student_id=s.id
                left join poker_ledger l on l.student_id=s.id and l.event='HAND'
                where s.id in (:ids)
                group by s.id,u.id,p.student_id
                """, Map.of("ids", ids), r -> {
            profiles.put(r.getObject(1, UUID.class), new Profile(r.getString(2), r.getString(3), r.getBytes(4),
                    new Stats(r.getLong(5),r.getLong(6),r.getLong(7),r.getLong(8),r.getLong(9))));
        });
        return profiles;
    }
}
