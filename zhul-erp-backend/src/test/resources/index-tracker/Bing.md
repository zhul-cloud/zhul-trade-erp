# Bing 索引提交追踪表

**用途**：追踪 fouwell.com 每个页面在 Bing 上的真实收录状态。和 [[GSC索引提交追踪表]] 是同一份URL清单（都来自 `sitemap-v2.xml`），`scripts/sync-indexing-tracker.js` 每次运行时两张表一起更新，保持关联——新页面上线不会漏记在其中一张表里。

**为什么Bing这张表没有"提交状态"列（跟GSC表结构不同）**：GSC没有批量提交API，"提交"必须人工逐条点，所以GSC表需要"未提交/已提交"这一列防止遗漏。Bing不一样——2026-09-14起`sitemap-v2.xml`里的全部URL已经通过两条自动化路径批量"提交"给Bing了：① Bing Webmaster Tools里注册了`sitemap-v2.xml`（一次注册，Bing持续自己重新抓取）② `scripts/indexnow-submit.js`接进了`scripts/deploy.sh`，每次部署自动把全量URL推送给IndexNow协议（Bing/Yandex等）。也就是说对Bing而言，**只要URL出现在这张表里，就已经算"提交过"了，不需要再单独跟踪提交这个动作**——这张表真正要跟踪的是提交之后**有没有真的被收录**，这个必须用Bing Webmaster Tools的"URL检查"工具逐条人工核实，Bing没有对外开放批量查收录状态的API（跟GSC类似的限制，2026-09-14确认）。

**维护流程**：
1. `node scripts/sync-indexing-tracker.js` 跑完后，本表和GSC表会一起收到新增URL的行（状态默认"未确认"）
2. 定期（比如每周）挑几条"未确认"的行，登录 Bing Webmaster Tools（可用`ego-browser`，复用用户已登录的会话）→ URL检查 → 核实是否已收录 → 改成"已确认收录"+日期
3. 优先级：型号页 > 品类/品牌Hub页 > 核心页面（跟GSC表一致的判断）

**已知情况（2026-09-14首次建表）**：手动测试过一个型号页（6ES7131-6BH01-0BA0），Bing URL检查工具返回"识别但存在问题导致无法编制索引"的通用提示——排查后没有发现具体技术缺陷（详见 `wiki/log.md` 当天记录），判断是新域名+零外链权威度导致Bing整体索引意愿低，不是单页bug。这张表建好后可以持续观察这个判断对不对。

---

## 追踪表

| URL | 类型 | 创建时间 | 收录确认状态 | 确认日期 | 备注 |
|---|---|---|---|---|---|
| https://fouwell.com/products/allen-bradley-powerflex-700-20bd014a3aynacd0/ | 型号页 | 2026-11-26 20:29 | 未确认 |  |  |
| https://fouwell.com/brands/sika/ | 品牌Hub | 2026-11-26 20:22 | 未确认 |  |  |
| https://fouwell.com/products/sika-vhs-vhs10m01171i21/ | 型号页 | 2026-11-26 20:22 | 未确认 |  |  |
| https://fouwell.com/products/abb-npba-npba-12/ | 型号页 | 2026-11-26 15:12 | 未确认 |  |  |
| https://fouwell.com/products/mitsubishi-melsec-iq-f-fx5u-fx5u-32mr-es/ | 型号页 | 2026-11-26 15:06 | 未确认 |  |  |
| https://fouwell.com/products/mitsubishi-melsec-iq-f-fx5s-fx5s-30mt-es/ | 型号页 | 2026-11-26 15:00 | 未确认 |  |  |
| https://fouwell.com/brands/nidec/ | 品牌Hub | 2026-11-26 14:42 | 未确认 |  |  |
| https://fouwell.com/products/nidec-e1540h-e1540h24b7az-00/ | 型号页 | 2026-11-26 14:42 | 未确认 |  |  |
| https://fouwell.com/products/mitsubishi-mds-d-mds-d-cv-300/ | 型号页 | 2026-11-26 14:27 | 未确认 |  |  |
| https://fouwell.com/brands/norgren/ | 品牌Hub | 2026-11-26 14:22 | 未确认 |  |  |
| https://fouwell.com/products/norgren-olympian-plus-b68g-8gk-ar3-rlg/ | 型号页 | 2026-11-26 14:22 | 未确认 |  |  |
| https://fouwell.com/products/schneider-altivar-71-atv71hd30n4/ | 型号页 | 2026-11-26 14:14 | 未确认 |  |  |
| https://fouwell.com/products/omron-nx-series-nx-id3417/ | 型号页 | 2026-11-26 14:01 | 未确认 |  |  |
| https://fouwell.com/products/mitsubishi-mds-d2-mds-d2-v2-8080/ | 型号页 | 2026-11-26 13:52 | 未确认 |  |  |
| https://fouwell.com/products/siemens-simatic-s7-1500-6gk7542-5fx00-0xe0/ | 型号页 | 2026-11-04 21:17 | 未确认 |  |  |
| https://fouwell.com/products/siemens-simatic-et200sp-6es7132-6bh01-0ba0/ | 型号页 | 2026-11-04 11:41 | 未确认 |  |  |
| https://fouwell.com/products/siemens-sitop-psu4200-6ep3336-3sb00-0ax0/ | 型号页 | 2026-11-03 07:00 | 未确认 |  |  |
| https://fouwell.com/products/siemens-sitop-psu2200-6ep3333-3sa00-0ay0/ | 型号页 | 2026-11-02 12:11 | 未确认 |  |  |
| https://fouwell.com/brands/horiba/ | 品牌Hub | 2026-11-01 10:33 | 未确认 |  |  |
| https://fouwell.com/products/horiba-48-96-6108-50b/ | 型号页 | 2026-11-01 10:33 | 未确认 |  |  |
| https://fouwell.com/brands/leadshine/ | 品牌Hub | 2026-11-01 09:12 | 未确认 |  |  |
| https://fouwell.com/products/leadshine-isv2-can-isv2-can8075v48g/ | 型号页 | 2026-11-01 09:12 | 未确认 |  |  |
| https://fouwell.com/products/omron-e5ec-800-e5ec-pr2adm-814/ | 型号页 | 2026-10-31 18:28 | 未确认 |  |  |
| https://fouwell.com/products/omron-e5ec-800-e5ec-cr2adm-804/ | 型号页 | 2026-10-29 22:29 | 未确认 |  |  |
| https://fouwell.com/products/azbil-sdc36-c36-c36tc0ua2200/ | 型号页 | 2026-10-29 08:39 | 未确认 |  |  |
| https://fouwell.com/brands/azbil/ | 品牌Hub | 2026-10-29 08:15 | 未确认 |  |  |
| https://fouwell.com/products/azbil-sdc15-c15-c15mtv0ra0100/ | 型号页 | 2026-10-29 08:15 | 未确认 |  |  |
| https://fouwell.com/brands/smc/ | 品牌Hub | 2026-10-29 00:14 | 未确认 |  |  |
| https://fouwell.com/products/smc-sy5000-sy5140-5l0z/ | 型号页 | 2026-10-29 00:14 | 未确认 |  |  |
| https://fouwell.com/products/omron-s8vk-c-s8vk-c12024-ed2/ | 型号页 | 2026-10-28 22:43 | 未确认 |  |  |
| https://fouwell.com/brands/stiko/ | 品牌Hub | 2026-10-28 21:31 | 未确认 |  |  |
| https://fouwell.com/products/stiko-s-n-024366/ | 型号页 | 2026-10-28 21:31 | 未确认 |  |  |
| https://fouwell.com/products/wecon-pi8000ig-pi8150ig/ | 型号页 | 2026-10-28 20:06 | 未确认 |  |  |
| https://fouwell.com/products/kinco-md200-300-md204l/ | 型号页 | 2026-10-28 19:04 | 未确认 |  |  |
| https://fouwell.com/brands/mean-well/ | 品牌Hub | 2026-10-28 16:39 | 未确认 |  |  |
| https://fouwell.com/products/mean-well-edr-75-edr-75-12/ | 型号页 | 2026-10-28 16:39 | 未确认 |  |  |
| https://fouwell.com/products/omron-cp2e-cp2e-n60dr-d/ | 型号页 | 2026-10-28 13:46 | 未确认 |  |  |
| https://fouwell.com/products/siemens-3tk28-3tk2834-1bb40/ | 型号页 | 2026-10-28 10:26 | 未确认 |  |  |
| https://fouwell.com/products/abb-sh200-2cds212001r0164/ | 型号页 | 2026-10-28 09:38 | 未确认 |  |  |
| https://fouwell.com/products/abb-ax-1sfl991074r8611/ | 型号页 | 2026-10-28 08:09 | 未确认 |  |  |
| https://fouwell.com/products/abb-ax-1sbl931074r8010/ | 型号页 | 2026-10-28 07:49 | 未确认 |  |  |
| https://fouwell.com/products/abb-ax-1sbl281074r8010/ | 型号页 | 2026-10-28 07:06 | 未确认 |  |  |
| https://fouwell.com/products/pilz-pnoz-x-pnozxv1p-777602/ | 型号页 | 2026-10-27 22:38 | 未确认 |  |  |
| https://fouwell.com/brands/pilz/ | 品牌Hub | 2026-10-27 22:38 | 未确认 |  |  |
| https://fouwell.com/products/engler-ssm-ssm-1-b1-300-61-s4/ | 型号页 | 2026-10-27 21:01 | 未确认 |  |  |
| https://fouwell.com/brands/engler/ | 品牌Hub | 2026-10-27 21:01 | 未确认 |  |  |
| https://fouwell.com/products/siemens-sinamics-v20-6sl3210-5bb17-5bv1/ | 型号页 | 2026-10-27 20:10 | 未确认 |  |  |
| https://fouwell.com/products/siemens-s7-1200-6es7215-1ag40-0xb0/ | 型号页 | 2026-10-27 19:48 | 未确认 |  |  |
| https://fouwell.com/products/panasonic-minas-e-muma042p1s/ | 型号页 | 2026-10-27 18:06 | 未确认 |  |  |
| https://fouwell.com/products/omron-h3dk-h3dk-ge/ | 型号页 | 2026-10-27 14:42 | 未确认 |  |  |
| https://fouwell.com/products/mitsubishi-melservo-j2s-mr-j2s-100a/ | 型号页 | 2026-10-26 15:41 | 未确认 |  |  |
| https://fouwell.com/products/abb-ta25du-1saz211201r2040/ | 型号页 | 2026-10-22 15:05 | 未确认 |  |  |
| https://fouwell.com/products/abb-ta25du-1saz211201r2045/ | 型号页 | 2026-10-22 15:05 | 未确认 |  |  |
| https://fouwell.com/products/abb-ta25du-1saz211201r2047/ | 型号页 | 2026-10-22 15:05 | 未确认 |  |  |
| https://fouwell.com/products/siemens-simatic-s7-400-6es7952-1ak00-0aa0/ | 型号页 | 2026-10-16 17:47 | 未确认 |  |  |
| https://fouwell.com/products/abb-ta-tf-1saz201108r0001/ | 型号页 | 2026-10-16 17:47 | 未确认 |  |  |
| https://fouwell.com/brands/eaton/ | 品牌Hub | 2026-10-10 22:17 | 未确认 |  |  |
| https://fouwell.com/products/eaton-xt-xtce250l22c/ | 型号页 | 2026-10-10 22:17 | 未确认 |  |  |
| https://fouwell.com/products/siemens-sirius-3rt10-3rt1016-1bb42/ | 型号页 | 2026-10-09 09:48 | 未确认 |  |  |
| https://fouwell.com/products/delta-vfd-m-vfd015m21a/ | 型号页 | 2026-10-08 23:08 | 未确认 |  |  |
| https://fouwell.com/products/siemens-mp377-6av6644-0aa01-2ax0/ | 型号页 | 2026-10-08 17:57 | 未确认 |  |  |
| https://fouwell.com/products/omron-cj1w-cj1w-od262/ | 型号页 | 2026-10-08 12:35 | 未确认 |  |  |
| https://fouwell.com/products/yaskawa-a1000-cimr-ac4a0165aaa/ | 型号页 | 2026-10-08 09:30 | 未确认 |  |  |
| https://fouwell.com/products/yaskawa-a1000-cimr-ac4a0139aaa/ | 型号页 | 2026-10-08 07:32 | 未确认 |  |  |
| https://fouwell.com/products/yaskawa-v1000-cimr-vb4a0004bba/ | 型号页 | 2026-10-07 19:07 | 未确认 |  |  |
| https://fouwell.com/products/mitsubishi-fx0n-fx0n-3a/ | 型号页 | 2026-10-07 14:25 | 未确认 |  |  |
| https://fouwell.com/brands/kinco/ | 品牌Hub | 2026-10-07 14:09 | 未确认 |  |  |
| https://fouwell.com/products/kinco-sz-sz7pe10m/ | 型号页 | 2026-10-07 14:09 | 未确认 |  |  |
| https://fouwell.com/brands/weinview/ | 品牌Hub | 2026-10-07 13:49 | 未确认 |  |  |
| https://fouwell.com/products/weinview-tk-tk8071ip/ | 型号页 | 2026-10-07 13:49 | 未确认 |  |  |
| https://fouwell.com/products/delta-dvp-ex2-dvp20ex200r/ | 型号页 | 2026-09-24 14:42 | 未确认 |  |  |
| https://fouwell.com/products/delta-dvp-es2-dvp08xn211r/ | 型号页 | 2026-09-24 10:34 | 未确认 |  |  |
| https://fouwell.com/products/delta-dop-100-dop-110ws/ | 型号页 | 2026-09-24 09:58 | 未确认 |  |  |
| https://fouwell.com/products/delta-dop-100-dop-107eg/ | 型号页 | 2026-09-23 20:59 | 未确认 |  |  |
| https://fouwell.com/brands/imagingsource/ | 品牌Hub | 2026-09-22 19:46 | 未确认 |  |  |
| https://fouwell.com/products/imagingsource-dmk-33g-dmk-33gx264/ | 型号页 | 2026-09-22 19:46 | 未确认 |  |  |
| https://fouwell.com/brands/generic/ | 品牌Hub | 2026-09-22 16:00 | 未确认 |  |  |
| https://fouwell.com/products/generic-s11-m-s11-m3/ | 型号页 | 2026-09-22 16:00 | 未确认 |  |  |
| https://fouwell.com/products/lenze-8200-vector-e82ev551k2c/ | 型号页 | 2026-09-22 15:29 | 未确认 |  |  |
| https://fouwell.com/products/wecon-pi3070-pi3070ig-0/ | 型号页 | 2026-09-18 19:46 | 未确认 |  |  |
| https://fouwell.com/products/wecon-lx3v-lx3v-1616mr-a/ | 型号页 | 2026-09-18 19:02 | 未确认 |  |  |
| https://fouwell.com/brands/wecon/ | 品牌Hub | 2026-09-18 14:43 | 未确认 |  |  |
| https://fouwell.com/products/wecon-lx3v-lx3v-2tc-bd/ | 型号页 | 2026-09-18 14:43 | 未确认 |  |  |
| https://fouwell.com/brands/lenze/ | 品牌Hub | 2026-09-16 21:08 | 未确认 |  |  |
| https://fouwell.com/products/lenze-9300-evs9324-es/ | 型号页 | 2026-09-16 21:08 | 未确认 |  |  |
| https://fouwell.com/brands/balluff/ | 品牌Hub | 2026-09-14 22:31 | 未确认 |  |  |
| https://fouwell.com/products/balluff-btl7-btl7-e570-m0400-k-sr32/ | 型号页 | 2026-09-14 22:31 | 未确认 |  |  |
| https://fouwell.com/ | 核心页面 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/ | 核心页面 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/brands/ | 核心页面 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/about/ | 核心页面 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/contact/ | 核心页面 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/controllers/ | 品类Hub | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/hmi/ | 品类Hub | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/servo/ | 品类Hub | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/drives/ | 品类Hub | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/sensors/ | 品类Hub | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/spares/ | 品类Hub | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/brands/abb/ | 品牌Hub | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/brands/asa-schalttechnik/ | 品牌Hub | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/brands/airtac/ | 品牌Hub | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/brands/aliftech/ | 品牌Hub | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/brands/allen-bradley/ | 品牌Hub | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/brands/barksdale/ | 品牌Hub | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/brands/beckhoff/ | 品牌Hub | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/brands/bosch-rexroth/ | 品牌Hub | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/brands/burkert/ | 品牌Hub | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/brands/cx/ | 品牌Hub | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/brands/dpg/ | 品牌Hub | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/brands/danfoss/ | 品牌Hub | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/brands/delta/ | 品牌Hub | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/brands/fanox/ | 品牌Hub | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/brands/general/ | 品牌Hub | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/brands/haiwell/ | 品牌Hub | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/brands/honeywell/ | 品牌Hub | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/brands/invt/ | 品牌Hub | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/brands/jakon/ | 品牌Hub | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/brands/ls-electric/ | 品牌Hub | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/brands/mac/ | 品牌Hub | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/brands/mitsubishi/ | 品牌Hub | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/brands/omron/ | 品牌Hub | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/brands/posital/ | 品牌Hub | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/brands/pwerun/ | 品牌Hub | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/brands/panasonic/ | 品牌Hub | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/brands/pro-face/ | 品牌Hub | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/brands/queen/ | 品牌Hub | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/brands/schneider/ | 品牌Hub | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/brands/siemens/ | 品牌Hub | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/brands/turck/ | 品牌Hub | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/brands/telemecanique/ | 品牌Hub | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/brands/tianhe/ | 品牌Hub | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/brands/vega/ | 品牌Hub | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/brands/weidmller/ | 品牌Hub | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/brands/yaskawa/ | 品牌Hub | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/brands/ifm/ | 品牌Hub | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/siemens-s7-1200-6es7212-1ae40-0xb0/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/siemens-sirius-3rm1-3rm1002-1aa04/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/schneider-altivar-12-atv12hu15m2/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/schneider-lt3sa-telemecanique-lt3-sa00m/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/mitsubishi-fr-d700-fr-d740-050-ec/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/mitsubishi-fr-a700-fr-a740-7-5k/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/mitsubishi-fr-a800-fr-a840-7-5k/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/mitsubishi-melservo-j3-mr-j3-60b/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/omron-ns10-ns10-tv01b-v2/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/omron-mx2-3g3mx2-ab002-v1/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/omron-mx2-3g3mx2-ab002-v2/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/omron-accurax-g5-r88m-ke75030h/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/omron-accurax-g5-r88d-kn08h-ect/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/omron-e5ac-e5ac-qr4d5m-000/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/yaskawa-v1000-cimr-vb4a0038fba/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/yaskawa-ga500-ga50c4038eba/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/yaskawa-ga700-cipr-ga70d4038abma-aaaaba/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/yaskawa-a1000-cimr-ab4a0011fba/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/yaskawa-sigma-7-sgm7j-08a6a6c/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/yaskawa-sigma-ii-sgmah-04ada-tf13/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/allen-bradley-kinetix-350-2097-v34pr6-lm/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/allen-bradley-smc-3-150-c30nbd/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/abb-aibp-51-3afe68257913/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/abb-apow-01c-nred-61-3afe68249457/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/abb-agdr-71c-68561906a/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/abb-rplc-03c-3abd64644521/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/abb-plastic-fibre-optic-61059113/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/delta-as200-as228p-a/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/delta-asda-b3-asd-b3-0721-m/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/ls-electric-g100-lslv0004g100-4e0nn/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/ls-electric-xgt-xgf-pd4h/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/invt-gd200a-gd200a-018g-022p-4/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/pro-face-gp4000-pfxgp4301tadw/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/beckhoff-cp6702-cp6702-1028-0040/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/vega-vegapuls-6x-ps6x-2swydbxatkmkhaxxxxxxx/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/vega-vegapuls-6x-ps6x-222-2tc/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/vega-vegapuls-64-ps64-rxhcahxbm00m/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/honeywell-943-943-f4v-2d-1c0-300e/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/turck-ni5-g12k-ni5-g12k-ap6x/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/barksdale-b2t-b2t-a48ss-p5/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/posital-ocd-dpc1b-ocd-dpc1b-1212-c100-h3p/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/cx-csp50-csp50-8-500bz-5-30tg5/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/weidmller-skh-skh-f48/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/fanox-u3n-u3n-400/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/bosch-rexroth-h6xl-1-0630-h6xl-a00-0-m/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/tianhe-wdj36-wdj36-ii/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/dpg-5ik120gn-cf-5gn-20-k/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/general-80st-80st-m02430/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/abb-ua75-ua75-30-00ra/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/airtac-pk506-x-pk506/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/burkert-type-2000-id-no-00007225/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/danfoss-avta-avta15-003n2182/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/haiwell-b7h-b7h-w/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/jakon-jk76-jk76/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/mac-250b-250b-611ja/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/pwerun-fx3u-compatible-fx3u-30mr/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/omron-e2e-e2e-x18mb1d30/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/omron-e2e-e2e-x1r5f2/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/panasonic-minas-msm15205c/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/schneider-tesys-d-lc1d32m7/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/siemens-sinamics-s120-6sl3120-2te21-0aa4/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/siemens-sitop-psu8200-6ep3437-8sb00-0ay0/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/telemecanique-xs5-xs512blpal5/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/yaskawa-sigma-v-sgmgv-13dda6h/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/ifm-smartline-ac3216/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/omron-e6c2-c-e6c2-cwz6c-2500p-r/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/omron-g5-r88m-k1k530h-s2/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/siemens-simatic-et200sp-6es7193-6bp00-0da0/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/omron-cj1-cj1w-nc413/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/mitsubishi-got2000-gs2107-wtbd-n/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/mitsubishi-melsec-ans-a2uscpu-s1/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/omron-cp2e-n-cp2e-n60dt-d/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/abb-ac500-dc522/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/abb-ac500-di524/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/abb-sif2-sif2-b28n-v-02-po/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/asa-schalttechnik-sm-10-sm-10-t17s/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/aliftech-ag-39-ag-39df/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/honeywell-szr-ly-szr-ly4-n1-ac220v/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/queen-md-md-15wag-scs13-m16/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/siemens-simatic-et200sp-6es7131-6bh01-0ba0/ | 型号页 | 2026-09-14 16:41 | 未确认 |  | 2026-09-14手动测过URL检查，返回"识别但无法编制索引"通用提示；排查过技术健康度（200/无noindex/canonical正确/结构化数据完整/6张真实照片+视频）无发现具体缺陷，判断是新域名信任度问题，见页头"已知情况" |
| https://fouwell.com/products/siemens-simocode-pro-s-3uf7020-1au01-0/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |
| https://fouwell.com/products/siemens-simatic-s7-1200-sm1222-6es7222-1hh32-0xb0/ | 型号页 | 2026-09-14 16:41 | 未确认 |  |  |

---

## 与GSC索引提交追踪表的关系

两张表追踪同一份URL清单，但含义不同：
- [[GSC索引提交追踪表]] 的"提交状态"列有意义（因为GSC需要人工逐条提交，这一列防止遗漏）
- 本表没有"提交状态"列（因为Bing的提交已经批量自动化，不需要逐条track），只track"收录确认状态"

两张表都由同一个脚本（`scripts/sync-indexing-tracker.js`）维护新增URL的行，不会出现"一张表有这个URL、另一张没有"的情况。
