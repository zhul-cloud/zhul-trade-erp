package com.zhul.erp.modules.document.support;

import org.junit.jupiter.api.Test;

import java.awt.image.BufferedImage;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** 拼图铺满整行宽、按原比例不裁切、不留空格子；太高时整体缩小 */
class CollageTest {

    private static final int W = 780;
    private static final int GAP = 6;

    private static BufferedImage img(int w, int h) {
        return new BufferedImage(w, h, BufferedImage.TYPE_INT_RGB);
    }

    private static void keepsRatio(Collage c) {
        for (Collage.Cell cell : c.cells()) {
            double want = (double) cell.img().getWidth() / cell.img().getHeight();
            assertEquals(want, cell.w() / cell.h(), 0.01, "照片按原比例，不压扁不裁切");
        }
    }

    @Test
    void two_portraitAndLandscape_fillWidthEqualHeight() {
        Collage c = Collage.of(List.of(img(300, 400), img(400, 300)), W, 2000, GAP, 1);
        List<Collage.Cell> cells = c.cells();
        assertEquals(cells.get(0).h(), cells.get(1).h(), 0.01);
        assertEquals(W, cells.get(1).x() + cells.get(1).w(), 0.5, "合起来正好整行宽");
        assertEquals(GAP, cells.get(1).x() - cells.get(0).w(), 0.5);
        keepsRatio(c);
    }

    @Test
    void three_bigLeftStackedRight_noEmptyCorner() {
        Collage c = Collage.of(List.of(img(400, 300), img(400, 300), img(300, 400)), W, 2000, GAP, 1);
        List<Collage.Cell> cells = c.cells();
        Collage.Cell big = cells.get(0);
        Collage.Cell top = cells.get(1);
        Collage.Cell bottom = cells.get(2);
        assertEquals(W, top.x() + top.w(), 0.5);
        assertEquals(top.w(), bottom.w(), 0.01, "右边两张同宽");
        assertEquals(big.h(), bottom.y() + bottom.h(), 0.5, "左右等高，右下角不留空");
        keepsRatio(c);
    }

    @Test
    void four_twoRowsEachFullWidth() {
        Collage c = Collage.of(List.of(img(400, 300), img(300, 400), img(400, 300), img(400, 300)), W, 3000, GAP, 1);
        List<Collage.Cell> cells = c.cells();
        assertEquals(W, cells.get(1).x() + cells.get(1).w(), 0.5);
        assertEquals(W, cells.get(3).x() + cells.get(3).w(), 0.5);
        assertEquals(cells.get(0).h() + GAP, cells.get(2).y(), 0.5);
        keepsRatio(c);
    }

    @Test
    void single_tallPortrait_cappedAndCentered() {
        Collage c = Collage.of(List.of(img(300, 900)), W, 2000, GAP, 1);
        Collage.Cell cell = c.cells().get(0);
        assertTrue(cell.h() <= W * 0.85 + 0.5, "单张竖图不会占满一页");
        assertEquals(W / 2.0, cell.x() + cell.w() / 2, 0.5, "水平居中");
        keepsRatio(c);
    }

    @Test
    void tooTall_scaledDownToMaxHeight() {
        Collage c = Collage.of(List.of(img(300, 400), img(300, 400), img(300, 400), img(300, 400)), W, 600, GAP, 1);
        assertEquals(600, c.height());
        keepsRatio(c);
        Collage.Cell first = c.cells().get(0);
        Collage.Cell second = c.cells().get(1);
        assertEquals(W - (second.x() + second.w()), first.x(), 0.5, "缩小后水平居中");
    }

    @Test
    void render_isTwiceDisplaySize() {
        Collage c = Collage.of(List.of(img(400, 300), img(400, 300)), W, 2000, GAP, 2);
        BufferedImage out = c.render();
        assertEquals(W * 2, out.getWidth());
        assertEquals(c.height() * 2, out.getHeight());
    }
}
