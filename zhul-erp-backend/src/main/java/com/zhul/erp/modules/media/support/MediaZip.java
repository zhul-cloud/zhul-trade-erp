package com.zhul.erp.modules.media.support;

import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.framework.storage.FileStorageService;
import com.zhul.erp.modules.media.dto.MediaRef;
import com.zhul.erp.modules.media.service.MediaLibraryService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.zip.Deflater;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

/**
 * 素材打包下载：发品任务的参考素材、素材库的「下载选中」共用（audit BUS-121）。
 * 先算清单（校验失败按普通错误返回），再边读边写 zip，视频较大也不占内存。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class MediaZip {

    /** 一个包最多的文件数 */
    public static final int MAX_FILES = 50;

    private final MediaLibraryService mediaLibrary;
    private final FileStorageService files;

    /** zip 文件名、要打进包的文件（原文件名已去重）、说明（外链与超出上限的） */
    public record Plan(String fileName, List<Entry> files, List<String> notes) {
    }

    public record Entry(String name, String storage, String key, boolean publicRead) {
    }

    /** 按素材引用算清单；只打可发客户的素材，外部链接的写进说明 */
    public Plan plan(List<MediaRef> refs, String fileBase) {
        List<Entry> out = new ArrayList<>();
        List<String> notes = new ArrayList<>();
        Set<String> used = new HashSet<>();
        for (MediaRef ref : refs) {
            MediaLibraryService.FileSource src = mediaLibrary.source(ref);
            if (src.externalUrl() != null) {
                notes.add("外部链接的官方素材，没有打包：" + src.externalUrl());
                continue;
            }
            if (out.size() >= MAX_FILES) {
                notes.add("超过 " + MAX_FILES + " 个文件，没有打包：" + src.fileName());
                continue;
            }
            out.add(new Entry(uniqueName(safeName(src.fileName()), used), src.storage(), src.key(), src.publicRead()));
        }
        return new Plan(safeName(fileBase) + ".zip", out, notes);
    }

    /** 按清单边读边写 zip（图片视频本身已压缩，不再压缩，省 CPU）；某个文件读不到时跳过并写进说明，不让整个包损坏 */
    public void write(Plan plan, OutputStream out) throws IOException {
        List<String> notes = new ArrayList<>(plan.notes());
        try (ZipOutputStream zip = new ZipOutputStream(out, StandardCharsets.UTF_8)) {
            zip.setLevel(Deflater.NO_COMPRESSION);
            for (Entry f : plan.files()) {
                InputStream opened;
                try {
                    opened = files.open(f.storage(), f.key(), f.publicRead());
                } catch (BizException e) {
                    log.warn("素材打包时文件读取失败，已跳过，name={}, key={}", f.name(), f.key());
                    notes.add("文件读取失败，没有打包：" + f.name());
                    continue;
                }
                try (InputStream in = opened) {
                    zip.putNextEntry(new ZipEntry(f.name()));
                    in.transferTo(zip);
                    zip.closeEntry();
                }
            }
            if (!notes.isEmpty()) {
                zip.putNextEntry(new ZipEntry("说明.txt"));
                zip.write(String.join("\n", notes).getBytes(StandardCharsets.UTF_8));
                zip.closeEntry();
            }
        }
    }

    public static String safeName(String name) {
        String n = name == null ? "" : name.replaceAll("[\\\\/:*?\"<>|\\r\\n\\t]", "_").strip();
        return n.isEmpty() ? "file" : n;
    }

    /** 重名时在扩展名前加「 (2)」「 (3)」… */
    private static String uniqueName(String name, Set<String> used) {
        if (used.add(name.toLowerCase(Locale.ROOT))) {
            return name;
        }
        int dot = name.lastIndexOf('.');
        String base = dot > 0 ? name.substring(0, dot) : name;
        String ext = dot > 0 ? name.substring(dot) : "";
        for (int n = 2; ; n++) {
            String candidate = base + " (" + n + ")" + ext;
            if (used.add(candidate.toLowerCase(Locale.ROOT))) {
                return candidate;
            }
        }
    }
}
