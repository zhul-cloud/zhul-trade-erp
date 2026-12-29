package com.zhul.erp.modules.listing.service;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.core.type.TypeReference;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.framework.storage.FileStorageService;
import com.zhul.erp.framework.storage.ImageCompressor;
import com.zhul.erp.modules.attachment.entity.BizAttachmentDO;
import com.zhul.erp.modules.attachment.service.AttachmentService;
import com.zhul.erp.modules.listing.constants.ListingConstants;
import com.zhul.erp.modules.listing.dto.ListingMediaVO;
import com.zhul.erp.modules.listing.support.ListingJson;
import com.zhul.erp.modules.listing.support.ListingSheetBuilder;
import com.zhul.erp.modules.media.dto.MediaItemVO;
import com.zhul.erp.modules.media.dto.MediaRef;
import com.zhul.erp.modules.media.service.MediaLibraryService;
import lombok.Data;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import javax.imageio.stream.ImageInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Stream;
import java.util.zip.Deflater;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

/** 发品图片整理（spec product/listing-sheet「发品图片整理」）：量尺寸、选主图、按顺序打包，超限的缩小，过小的不放大 */
@Slf4j
@Component
@RequiredArgsConstructor
public class ListingImages {

    /** 两个平台的单张大小上限相同 */
    static final long MAX_BYTES = 5L * 1024 * 1024;
    private static final TypeReference<State> STATE = new TypeReference<>() {
    };

    private final MediaLibraryService mediaLibrary;
    private final FileStorageService files;
    private final AttachmentService attachments;
    private final ListingJson json;

    /** listing_sheet.images：量过的宽高（读不出为 0×0）、人工选中的主图；picked 为空表示自动取 */
    @Data
    @JsonIgnoreProperties(ignoreUnknown = true)
    public static class State {
        private Map<String, int[]> dims = new HashMap<>();
        private List<String> picked = new ArrayList<>();
        /** 产品图集；null 表示自动取没选作主图的图片 */
        private List<Pick> gallery;
    }

    @Data
    @JsonIgnoreProperties(ignoreUnknown = true)
    public static class Pick {
        private String media;
        private String album;
    }

    public State state(String value) {
        return json.read(value, STATE, State::new);
    }

    static int minEdge(String platform) {
        return ListingSheetBuilder.ALIBABA.equals(platform) ? 640 : 800;
    }

    /** 列出素材并定主图；没量过的图片读一次文件头，结果记在 state 里 */
    public List<ListingMediaVO> list(String platform, List<MediaItemVO> items, boolean reference, String brand, String model, State state) {
        List<ListingMediaVO> out = new ArrayList<>();
        int videos = 0;
        for (MediaItemVO i : items) {
            ListingMediaVO m = new ListingMediaVO();
            m.setRef(ref(i, brand, model));
            m.setKey(i.getItemId() != null ? "i" + i.getItemId() : "o" + i.getOfficialTable() + i.getOfficialId());
            m.setVideo(Objects.equals(i.getKind(), 2));
            m.setReference(reference);
            m.setFileName(i.getFileName());
            if (m.isVideo()) {
                m.setName("视频" + (++videos) + ext(i.getFileName(), ".mp4"));
            } else {
                measure(platform, m, state);
            }
            out.add(m);
        }
        List<ListingMediaVO> usable = out.stream().filter(m -> !m.isVideo() && m.getProblem() == null).toList();
        List<ListingMediaVO> chosen = new ArrayList<>();
        for (String k : state.getPicked()) {
            usable.stream().filter(m -> m.getKey().equals(k)).findFirst().ifPresent(chosen::add);
        }
        if (chosen.isEmpty()) {
            chosen.addAll(usable.subList(0, Math.min(ListingConstants.MAX_IMAGES, usable.size())));
        }
        for (int n = 0; n < chosen.size(); n++) {
            chosen.get(n).setName(String.format(Locale.ROOT, "%02d%s", n + 1, imageExt(chosen.get(n).getFileName())));
        }
        if (ListingSheetBuilder.ALIBABA.equals(platform)) {
            gallery(out, state);
        }
        return out;
    }

    /** 产品图集：没选过时取主图之外的合格图片 */
    private static void gallery(List<ListingMediaVO> media, State state) {
        Map<String, ListingMediaVO> usable = new LinkedHashMap<>();
        for (ListingMediaVO m : media) {
            if (m.isVideo()) {
                continue;
            }
            int edge = m.getWidth() == null ? 0 : Math.min(m.getWidth(), m.getHeight());
            if (edge >= ListingConstants.GALLERY_EDGE) {
                usable.put(m.getKey(), m);
            } else {
                m.setGalleryProblem(edge == 0 ? m.getProblem()
                        : "尺寸不够，至少 " + ListingConstants.GALLERY_EDGE + "×" + ListingConstants.GALLERY_EDGE);
            }
        }
        if (state.getGallery() == null) {
            usable.values().stream().filter(m -> m.getName() == null).limit(ListingConstants.MAX_GALLERY)
                    .forEach(m -> m.setAlbum(ListingConstants.ALBUM_DEFAULT));
            usable.values().removeIf(m -> m.getAlbum() == null);
        } else {
            Map<String, ListingMediaVO> chosen = new LinkedHashMap<>();
            for (Pick p : state.getGallery()) {
                ListingMediaVO m = usable.get(p.getMedia());
                if (m != null) {
                    m.setAlbum(p.getAlbum());
                    chosen.put(p.getMedia(), m);
                }
            }
            usable = chosen;
        }
        int n = 0;
        for (ListingMediaVO m : usable.values()) {
            m.setGalleryName(String.format(Locale.ROOT, "detail-%02d%s", ++n, imageExt(m.getFileName())));
        }
    }

    private void measure(String platform, ListingMediaVO m, State state) {
        int[] d = state.getDims().get(m.getKey());
        if (d == null) {
            d = read(m);
            if (d == null) {
                m.setProblem("外部链接的图片，先下载后上传到素材库");
                return;
            }
            state.getDims().put(m.getKey(), d);
        }
        m.setWidth(d[0]);
        m.setHeight(d[1]);
        int min = minEdge(platform);
        if (d[0] == 0) {
            m.setProblem("图片打不开");
        } else if (d[0] < min || d[1] < min) {
            m.setProblem("尺寸不够，至少 " + min + "×" + min);
        }
    }

    /** 外部链接返回 null；读不出尺寸返回 0×0 */
    private int[] read(ListingMediaVO m) {
        MediaLibraryService.FileSource src = source(m);
        if (src.externalUrl() != null) {
            return null;
        }
        try (InputStream in = files.open(src.storage(), src.key(), src.publicRead()); ImageInputStream img = ImageIO.createImageInputStream(in)) {
            Iterator<ImageReader> readers = ImageIO.getImageReaders(img);
            if (!readers.hasNext()) {
                return new int[2];
            }
            ImageReader reader = readers.next();
            try {
                reader.setInput(img, true, true);
                return new int[] {reader.getWidth(0), reader.getHeight(0)};
            } finally {
                reader.dispose();
            }
        } catch (IOException | BizException e) {
            log.warn("发品图片读取尺寸失败，key={}，原因={}", m.getKey(), e.toString());
            return new int[2];
        }
    }

    /** 本型号的发品素材按「用于发品」取，参考素材和官方素材按「可发客户」取 */
    private MediaLibraryService.FileSource source(ListingMediaVO m) {
        return !m.isReference() && m.getRef().getItemId() != null ? mediaLibrary.listingSource(m.getRef().getItemId()) : mediaLibrary.source(m.getRef());
    }

    /** 补上临时预览地址；取不到的留空，不影响其他内容 */
    public void preview(List<ListingMediaVO> media) {
        for (ListingMediaVO m : media) {
            try {
                m.setUrl(mediaLibrary.links(List.of(m.getRef()), false).get(0).url());
            } catch (BizException e) {
                m.setProblem(m.getProblem() == null ? "图片打不开" : m.getProblem());
            }
        }
    }

    /** 要打包的文件；convert 为图片，超限或 webp 时转成缩小的 JPG */
    public record Entry(String name, String storage, String key, boolean publicRead, boolean convert) {
    }

    public record Plan(List<Entry> files, List<String> notes) {
    }

    /** 选中的主图和视频、公司图片的打包清单：打包在没有登录上下文的线程里写，要先查好文件位置 */
    public Plan plan(List<ListingMediaVO> media, List<Long> companyImages) {
        List<Entry> out = new ArrayList<>();
        List<String> notes = new ArrayList<>();
        for (ListingMediaVO m : media) {
            List<String> names = Stream.of(m.getName(), m.getGalleryName()).filter(Objects::nonNull).toList();
            if (names.isEmpty()) {
                continue;
            }
            try {
                MediaLibraryService.FileSource src = source(m);
                if (src.externalUrl() != null) {
                    notes.add("外部链接的素材，没有打包：" + src.externalUrl());
                } else {
                    names.forEach(name -> out.add(new Entry(name, src.storage(), src.key(), src.publicRead(), !m.isVideo())));
                }
            } catch (BizException e) {
                notes.add("素材已删除，没有打包：" + String.join("、", names));
            }
        }
        int n = 0;
        for (Long id : companyImages) {
            n++;
            String name = String.format(Locale.ROOT, "公司图片/%02d", n);
            try {
                BizAttachmentDO a = attachments.require(id);
                out.add(new Entry(name + imageExt(a.getFileName()), a.getStorage(), a.getFileKey(), false, true));
            } catch (BizException e) {
                notes.add("图片已删除，没有打包：" + name);
            }
        }
        if (out.isEmpty()) {
            throw new BizException("没有可以下载的图片");
        }
        return new Plan(out, notes);
    }

    /** 按清单边读边写 zip；读不到的写进说明，不让整个包损坏 */
    public void write(Plan plan, OutputStream out) throws IOException {
        List<String> notes = new ArrayList<>(plan.notes());
        try (ZipOutputStream zip = new ZipOutputStream(out, StandardCharsets.UTF_8)) {
            zip.setLevel(Deflater.NO_COMPRESSION);
            for (Entry e : plan.files()) {
                try (InputStream in = files.open(e.storage(), e.key(), e.publicRead())) {
                    if (e.convert()) {
                        image(zip, e.name(), in.readAllBytes(), notes);
                    } else {
                        zip.putNextEntry(new ZipEntry(e.name()));
                        in.transferTo(zip);
                        zip.closeEntry();
                    }
                } catch (BizException ex) {
                    log.warn("发品图片打包时读取失败，已跳过，name={}", e.name());
                    notes.add("文件读取失败，没有打包：" + e.name());
                }
            }
            if (!notes.isEmpty()) {
                zip.putNextEntry(new ZipEntry("说明.txt"));
                zip.write(String.join("\n", notes).getBytes(StandardCharsets.UTF_8));
                zip.closeEntry();
            }
        }
    }

    private void image(ZipOutputStream zip, String name, byte[] data, List<String> notes) throws IOException {
        if (data.length > MAX_BYTES || webp(data)) {
            byte[] small = ImageCompressor.toJpeg(data, files.workDir());
            if (small == null) {
                notes.add("图片没有缩小成功，按原文件打包：" + name);
            } else {
                data = small;
                name = name.substring(0, name.lastIndexOf('.')) + ".jpg";
            }
        }
        zip.putNextEntry(new ZipEntry(name));
        zip.write(data);
        zip.closeEntry();
    }

    private static boolean webp(byte[] d) {
        return d.length > 12 && d[8] == 'W' && d[9] == 'E' && d[10] == 'B' && d[11] == 'P';
    }

    /** webp 打包时转成 jpg，名字先按转换后的写，和执行单上显示的一致 */
    private static String imageExt(String fileName) {
        return ".png".equals(ext(fileName, ".jpg")) ? ".png" : ".jpg";
    }

    private static String ext(String fileName, String def) {
        int dot = fileName == null ? -1 : fileName.lastIndexOf('.');
        String e = dot < 0 ? "" : fileName.substring(dot).toLowerCase(Locale.ROOT);
        return e.matches("\\.[a-z0-9]{2,4}") ? e : def;
    }

    private static MediaRef ref(MediaItemVO i, String brand, String model) {
        MediaRef r = new MediaRef();
        r.setItemId(i.getItemId());
        r.setOfficialTable(i.getOfficialTable());
        r.setOfficialId(i.getOfficialId());
        r.setBrand(brand);
        r.setModel(model);
        return r;
    }
}
