## ADDED Requirements

### Requirement: CI 行备注
生成商业发票（CI）时，每个型号行 SHALL 输出订单行的客户备注（来自 PI 行备注，见 `sales/proforma-invoice`「PI 行备注带自报价单」），模版用 `${item.remark}`；订单行没有客户备注时为空。订单行上只在系统内显示的型号备注不输出到 CI。

#### Scenario: CI 输出行备注
- **WHEN** 订单行的客户备注为「2021 年产，原包装」，内部型号备注为「供应商闲鱼」，业务员生成 CI
- **THEN** CI 这一行输出「2021 年产，原包装」，不出现「供应商闲鱼」
