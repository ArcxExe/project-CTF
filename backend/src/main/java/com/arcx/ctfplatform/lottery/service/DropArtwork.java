package com.arcx.ctfplatform.lottery.service;

import com.arcx.ctfplatform.lottery.dto.DropDto.*;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import javax.imageio.ImageIO;
import javax.imageio.stream.MemoryCacheImageInputStream;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.*;

@Component
@RequiredArgsConstructor
class DropArtwork {
    private final JdbcTemplate db;

    Optional<Artwork> find(UUID imageId) {
        return db.query("select data from ctf_drop_artwork where image_id=?",
                (r,i) -> new Artwork(r.getBytes(1)),imageId).stream().findFirst();
    }

    Optional<Artwork> findIcon(UUID id) {
        return db.query("select data from ctf_drop_icon_images where id=?",
                (r,i) -> new Artwork(r.getBytes(1)),id).stream().findFirst();
    }

    Optional<IconSource> iconSource(UUID id) {
        return db.query("""
                select coalesce(source_png,data),zoom,pos_x,pos_y from ctf_drop_icon_images where id=?
                """,(r,i) -> new IconSource(r.getBytes(1),r.getInt(2)==0 ? null :
                        new Crop(r.getInt(2),r.getInt(3),r.getInt(4))),id).stream().findFirst();
    }

    private static BufferedImage thumbnail(BufferedImage source, Crop crop) {
        if (crop != null) {
            int side = Math.max(1,Math.round(Math.min(source.getWidth(),source.getHeight())*100f/crop.zoom()));
            int x = Math.round((source.getWidth()-side)*crop.x()/100f);
            int y = Math.round((source.getHeight()-side)*crop.y()/100f);
            source = source.getSubimage(x,y,side,side);
        }
        double scale = 96d/Math.max(source.getWidth(),source.getHeight());
        if (scale>=1) return source;
        var image = new BufferedImage(Math.max(1,(int)Math.round(source.getWidth()*scale)),
                Math.max(1,(int)Math.round(source.getHeight()*scale)),BufferedImage.TYPE_INT_ARGB);
        var graphics = image.createGraphics();
        try {
            graphics.setRenderingHint(RenderingHints.KEY_INTERPOLATION,RenderingHints.VALUE_INTERPOLATION_BICUBIC);
            graphics.drawImage(source,0,0,image.getWidth(),image.getHeight(),null);
        } finally {
            graphics.dispose();
        }
        return image;
    }

    private Icon storeIcon(UUID box, Icon icon, Set<UUID> active) {
        if (icon == null) return null;
        if (icon.symbol() == Symbol.TEXT && (icon.text() == null || icon.text().isBlank()))
            throw new IllegalArgumentException("Введите текст иконки");
        if (icon.symbol() != Symbol.IMAGE) return icon.stored(null);
        var id = icon.imageId();
        if (icon.upload()!=null) {
            id = UUID.randomUUID();
            var source = decode(icon.upload());
            var crop = icon.crop();
            db.update("""
                    insert into ctf_drop_icon_images(id,case_id,data,source_png,zoom,pos_x,pos_y)
                    values(?,?,?,?,?,?,?)
                    """,id,box,png(thumbnail(source,crop)),png(source),
                    crop==null?0:crop.zoom(),crop==null?50:crop.x(),crop==null?50:crop.y());
        } else if (id == null || !Boolean.TRUE.equals(db.queryForObject(
                "select exists(select 1 from ctf_drop_icon_images where id=? and case_id=?)",Boolean.class,id,box))) {
            throw new IllegalArgumentException("Загрузите картинку иконки заново");
        }
        active.add(id);
        return icon.stored(id);
    }

    private Box storeIcons(Box box, Set<UUID> active) {
        if (!box.odds().keySet().containsAll(box.icons().keySet()) || !box.odds().keySet().containsAll(box.fixedOdds()))
            throw new IllegalArgumentException("Проверьте выбранные варианты кейса");
        var icons = new EnumMap<Prize,Icon>(Prize.class);
        box.icons().forEach((key,icon) -> icons.put(key,storeIcon(box.id(),icon,active)));
        var points = box.points().stream().map(p -> new Points(p.prize(),p.amount(),p.weight(),
                storeIcon(box.id(),p.icon(),active),p.fixed())).toList();
        return new Box(box.id(),box.title(),box.theme(),box.active(),box.source(),box.price(),box.replaceGrade(),
                box.odds(),points,box.appearance(),icons,box.fixedOdds());
    }

    // Called only while holding the catalog row lock. Never put the upload into config JSON or audit logs.
    List<Box> save(List<Box> boxes) {
        Map<UUID,UUID> previous = new HashMap<>();
        db.query("select case_id,image_id from ctf_drop_artwork", r -> {
            previous.put(r.getObject(1,UUID.class), r.getObject(2,UUID.class));
        });
        List<Box> result = new ArrayList<>();
        Set<UUID> active = new HashSet<>();
        for (var input : boxes) {
            var box = storeIcons(input,active);
            var look = box.appearance();
            if (look != null && look.upload() != null) {
                UUID id = UUID.randomUUID();
                db.update("""
                        insert into ctf_drop_artwork(case_id,image_id,data) values(?,?,?)
                        on conflict(case_id) do update set image_id=excluded.image_id,data=excluded.data
                        """,box.id(),id,png(decode(look.upload())));
                previous.remove(box.id());
                result.add(box.withAppearance(look.stored(id)));
            } else {
                if (look != null && look.imageId()!=null && !look.imageId().equals(previous.remove(box.id())))
                    throw new IllegalArgumentException("Картинка кейса недоступна. Загрузите её заново");
                result.add(box);
            }
        }
        for (var id : previous.keySet()) db.update("delete from ctf_drop_artwork where case_id=?",id);
        db.update("update ctf_drop_icon_images set source_png=null where source_png is not null and not (id = any(?))",
                ps -> ps.setArray(1,ps.getConnection().createArrayOf("uuid",active.toArray())));
        db.update("""
                delete from ctf_drop_icon_images i where not (i.id = any(?))
                and not exists (select 1 from ctf_drop_openings o where o.icon is not null and o.icon->>'imageId'=i.id::text)
                """, ps -> ps.setArray(1,ps.getConnection().createArrayOf("uuid",active.toArray())));
        return result;
    }

    // The browser scales and converts uploads to PNG. Check dimensions before decoding and strip metadata.
    private static byte[] png(BufferedImage image) {
        try {
            var out = new ByteArrayOutputStream();
            ImageIO.write(image,"png",out);
            return out.toByteArray();
        } catch (IOException e) {
            throw new IllegalStateException("Не удалось сохранить изображение",e);
        }
    }

    private static BufferedImage decode(byte[] data) {
        var reader = ImageIO.getImageReadersByFormatName("png").next();
        try (var input = new MemoryCacheImageInputStream(new ByteArrayInputStream(data))) {
            reader.setInput(input,true,true);
            if (data.length > 1_200_000 || reader.getWidth(0)>512 || reader.getHeight(0)>512)
                throw new IOException("Image too large");
            return reader.read(0);
        } catch (IOException | RuntimeException e) {
            throw new IllegalArgumentException("Не удалось прочитать картинку кейса. Выберите другое изображение",e);
        } finally {
            reader.dispose();
        }
    }
}
