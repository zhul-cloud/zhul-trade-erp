package com.zhul.erp.modules.finance.support;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import java.math.BigDecimal;

import static org.junit.jupiter.api.Assertions.assertEquals;

class RmbUpperTest {

    @ParameterizedTest
    @CsvSource({"0,零元整", "0.05,伍分", "0.50,伍角整", "1.05,壹元零伍分", "10,壹拾元整", "5636.36,伍仟陆佰叁拾陆元叁角陆分",
            "27000,贰万柒仟元整", "10001,壹万零壹元整", "100200,壹拾万零贰佰元整", "1000000,壹佰万元整", "100000001,壹亿零壹元整",
            "20300.10,贰万零叁佰元壹角整", "-12.3,负壹拾贰元叁角整", "1010,壹仟零壹拾元整", "9999999999.99,玖拾玖亿玖仟玖佰玖拾玖万玖仟玖佰玖拾玖元玖角玖分"})
    void upper(String amount, String expected) {
        assertEquals(expected, RmbUpper.of(new BigDecimal(amount)));
    }
}
