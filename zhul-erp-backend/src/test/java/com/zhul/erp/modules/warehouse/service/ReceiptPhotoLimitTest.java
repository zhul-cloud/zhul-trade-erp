package com.zhul.erp.modules.warehouse.service;

import com.zhul.erp.modules.warehouse.entity.PurchaseReceiptItemDO;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import java.util.List;
import java.util.stream.IntStream;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.assertEquals;

/** 验收照片上限：型号数 × 6，不足 20 按 20（规格 warehouse/purchase-receipt「验收照片数量上限」） */
class ReceiptPhotoLimitTest {

    @ParameterizedTest
    @CsvSource({"1,20", "3,20", "4,24", "8,48"})
    void followsModelCount(int models, int limit) {
        assertEquals(limit, ReceiptService.attachmentLimit(IntStream.range(0, models).mapToObj(i -> item("Siemens", "M-" + i)).toList()));
    }

    @Test
    void sameModelCountsOnce() {
        List<PurchaseReceiptItemDO> items = Stream.of(item("Siemens", "A"), item("Siemens", "B"), item("Siemens", "C"),
                item("Siemens", "D"), item("Siemens", "A")).toList();
        assertEquals(24, ReceiptService.attachmentLimit(items));
    }

    private static PurchaseReceiptItemDO item(String brand, String model) {
        PurchaseReceiptItemDO i = new PurchaseReceiptItemDO();
        i.setBrand(brand);
        i.setModel(model);
        return i;
    }
}
