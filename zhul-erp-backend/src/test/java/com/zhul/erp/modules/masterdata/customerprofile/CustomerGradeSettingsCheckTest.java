package com.zhul.erp.modules.masterdata.customerprofile;

import com.zhul.erp.modules.masterdata.customerprofile.support.CustomerGradeSettings;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/** 经营等级参数保存前的格式与顺序校验（系统参数页），填错时拒绝保存，不再悄悄退回默认值 */
class CustomerGradeSettingsCheckTest {

    private static final String R = "customer.grade.recency-days";
    private static final String F = "customer.grade.frequency-orders";
    private static final String M = "customer.grade.monetary-usd";
    private static final String W = "customer.grade.weights";
    private static final String CUT = "customer.grade.cutoffs";
    private static final String FOLLOW = "customer.grade.follow-days";

    @Test
    void defaultsPass() {
        assertThat(CustomerGradeSettings.check(R, "30,90,180,365")).isNull();
        assertThat(CustomerGradeSettings.check(F, "13,6,3,1")).isNull();
        assertThat(CustomerGradeSettings.check(M, "9000,4700,4000,1800")).isNull();
        assertThat(CustomerGradeSettings.check(W, "0.3,0.4,0.3")).isNull();
        assertThat(CustomerGradeSettings.check(CUT, "4.5,3.5,2.5")).isNull();
        assertThat(CustomerGradeSettings.check(FOLLOW, "7,14,30,60")).isNull();
    }

    @Test
    void otherKeysNotChecked() {
        assertThat(CustomerGradeSettings.check("purchase.transit.default-days", "随便")).isNull();
    }

    @Test
    void spacesAllowed() {
        assertThat(CustomerGradeSettings.check(R, " 30, 90 ,180,365 ")).isNull();
    }

    @Test
    void wrongCountRejected() {
        assertThat(CustomerGradeSettings.check(R, "30,90,180")).contains("4 个数");
        assertThat(CustomerGradeSettings.check(R, "30,90,180,365,")).contains("4 个数");
        assertThat(CustomerGradeSettings.check(R, "")).contains("4 个数");
        assertThat(CustomerGradeSettings.check(R, null)).contains("4 个数");
    }

    @Test
    void chineseCommaOrTextRejected() {
        // 中文逗号分不开，个数不对
        assertThat(CustomerGradeSettings.check(R, "30，90，180，365")).contains("4 个数");
        assertThat(CustomerGradeSettings.check(R, "30,90,abc,365")).contains("第 3 个不是数字");
    }

    @Test
    void orderEnforced() {
        assertThat(CustomerGradeSettings.check(R, "365,180,90,30")).contains("从小到大");
        assertThat(CustomerGradeSettings.check(R, "30,30,180,365")).contains("不能相等");
        assertThat(CustomerGradeSettings.check(F, "1,3,6,13")).contains("从大到小");
        assertThat(CustomerGradeSettings.check(M, "9000,9000,4000,1800")).contains("从大到小");
        assertThat(CustomerGradeSettings.check(CUT, "2.5,3.5,4.5")).contains("从大到小");
        // 跟进间隔允许相等
        assertThat(CustomerGradeSettings.check(FOLLOW, "7,7,30,60")).isNull();
        assertThat(CustomerGradeSettings.check(FOLLOW, "60,30,14,7")).contains("从小到大");
    }

    @Test
    void rangeAndIntegerEnforced() {
        assertThat(CustomerGradeSettings.check(R, "0,90,180,365")).contains("1 以上");
        assertThat(CustomerGradeSettings.check(R, "30.5,90,180,365")).contains("整数");
        assertThat(CustomerGradeSettings.check(F, "13,6,3,-1")).contains("1 以上");
        // F 最后一档填 0 时 0 单也得 2 分，与规格「0 张 1 分」冲突
        assertThat(CustomerGradeSettings.check(F, "13,6,3,0")).contains("1 以上");
        assertThat(CustomerGradeSettings.check(M, "9000,4700,4000,0")).contains("0.01 以上");
        assertThat(CustomerGradeSettings.check(CUT, "5.5,3.5,2.5")).contains("1–5");
        assertThat(CustomerGradeSettings.check(M, "9000.50,4700,4000,1800")).isNull();
    }

    /** 整数与读取时的 Integer.parseInt 同口径：能通过校验的值，params() 一定读得出来 */
    @Test
    void integerMatchesParseInt() {
        assertThat(CustomerGradeSettings.check(R, "30.0,90,180,365")).contains("整数");
        assertThat(CustomerGradeSettings.check(R, "1e2,200,300,400")).contains("整数");
        assertThat(CustomerGradeSettings.check(R, "30,90,180,3000000000")).contains("整数");
        assertThat(CustomerGradeSettings.check(FOLLOW, "7,14,30,2147483647")).isNull();
    }

    @Test
    void weightsMustSumToOne() {
        assertThat(CustomerGradeSettings.check(W, "0.3,0.3,0.3")).contains("等于 1").contains("0.9");
        assertThat(CustomerGradeSettings.check(W, "0.5,0.5,0")).isNull();
        assertThat(CustomerGradeSettings.check(W, "1.2,-0.1,-0.1")).contains("0–1");
    }
}
