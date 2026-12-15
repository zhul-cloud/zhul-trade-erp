package com.zhul.erp.modules.document.support;

import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.util.ArrayList;
import java.util.List;

/**
 * 客户清单里一个型号的照片（1–4 张）拼成一张图：按每张照片的原始比例铺满整行宽度，不裁切、不留空格子。
 * <ul>
 *   <li>1 张：整行宽；太高时按高度上限缩小，水平居中</li>
 *   <li>2 张：一行两张，等高，合起来正好整行宽</li>
 *   <li>3 张：第 1 张在左边做大图，2、3 张在右边上下叠放，左右等高</li>
 *   <li>4 张：两行，每行两张等高</li>
 * </ul>
 * 总高度超过 maxHeight（一页放得下的高度）时整体等比缩小、水平居中。坐标单位为显示像素，绘制时放大 {@code scale} 倍。
 */
final class Collage {

    /** 一张照片在拼图里的位置（显示像素） */
    record Cell(BufferedImage img, double x, double y, double w, double h) {
    }

    private static final double SINGLE_MAX_RATIO = 0.85;

    private final int width;
    private final int height;
    private final int scale;
    private final List<Cell> cells;

    private Collage(int width, int height, int scale, List<Cell> cells) {
        this.width = width;
        this.height = height;
        this.scale = scale;
        this.cells = cells;
    }

    static Collage of(List<BufferedImage> imgs, int width, int maxHeight, int gap, int scale) {
        List<Cell> cells = new ArrayList<>(imgs.size());
        double h;
        switch (imgs.size()) {
            case 1 -> {
                BufferedImage a = imgs.get(0);
                double ch = Math.min(width / ratio(a), width * SINGLE_MAX_RATIO);
                double cw = ch * ratio(a);
                cells.add(new Cell(a, (width - cw) / 2, 0, cw, ch));
                h = ch;
            }
            case 2 -> h = row(cells, imgs, width, 0, gap);
            case 3 -> {
                BufferedImage a = imgs.get(0);
                double ra = ratio(a);
                double inv = 1 / ratio(imgs.get(1)) + 1 / ratio(imgs.get(2));
                // 左宽 = ra × 高，右宽 wr 时右边两张叠起来的高 = wr × inv + gap，两边等高、左宽 + gap + 右宽 = 整行宽
                double wr = (width - gap - ra * gap) / (1 + ra * inv);
                h = wr * inv + gap;
                double wl = width - gap - wr;
                cells.add(new Cell(a, 0, 0, wl, h));
                double h1 = wr / ratio(imgs.get(1));
                cells.add(new Cell(imgs.get(1), wl + gap, 0, wr, h1));
                cells.add(new Cell(imgs.get(2), wl + gap, h1 + gap, wr, h - h1 - gap));
            }
            default -> {
                double h1 = row(cells, imgs.subList(0, 2), width, 0, gap);
                h = h1 + gap + row(cells, imgs.subList(2, Math.min(4, imgs.size())), width, h1 + gap, gap);
            }
        }
        if (h > maxHeight) {
            double k = maxHeight / h;
            double offset = (width - width * k) / 2;
            List<Cell> scaled = new ArrayList<>(cells.size());
            for (Cell c : cells) {
                scaled.add(new Cell(c.img(), offset + c.x() * k, c.y() * k, c.w() * k, c.h() * k));
            }
            cells = scaled;
            h = maxHeight;
        }
        return new Collage(width, (int) Math.ceil(h), scale, cells);
    }

    /** 一行等高排开，合起来正好 width 宽；返回行高 */
    private static double row(List<Cell> cells, List<BufferedImage> imgs, int width, double y, int gap) {
        double sum = 0;
        for (BufferedImage i : imgs) {
            sum += ratio(i);
        }
        double h = (width - gap * (imgs.size() - 1)) / sum;
        double x = 0;
        for (BufferedImage i : imgs) {
            double w = h * ratio(i);
            cells.add(new Cell(i, x, y, w, h));
            x += w + gap;
        }
        return h;
    }

    private static double ratio(BufferedImage i) {
        return (double) i.getWidth() / i.getHeight();
    }

    int height() {
        return height;
    }

    List<Cell> cells() {
        return cells;
    }

    /** 白底，按 scale 倍像素绘制 */
    BufferedImage render() {
        BufferedImage out = new BufferedImage(width * scale, height * scale, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = out.createGraphics();
        g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
        g.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
        g.setColor(Color.WHITE);
        g.fillRect(0, 0, out.getWidth(), out.getHeight());
        for (Cell c : cells) {
            g.drawImage(c.img(), (int) Math.round(c.x() * scale), (int) Math.round(c.y() * scale),
                    (int) Math.round(c.w() * scale), (int) Math.round(c.h() * scale), null);
        }
        g.dispose();
        return out;
    }
}
