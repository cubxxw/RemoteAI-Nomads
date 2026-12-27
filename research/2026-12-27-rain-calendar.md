# 16 城降水日历与晚间工位核对

[选城首页](../README.md) · [互动日历](https://roamorrow.com/nomads/guides/rain-calendar/) · [逐城查询与分档](../web/data/rain-calendar.json)

2026-12-27 复核。问题是一个人在一月到当地生活，工作日按北京时间开会时，哪些城市和工位值得再问。住宿样本只用来算入住资金。本文不判断入境资格，不改历史预算、评分或推荐顺序。

## 为什么不能只看月均温

[Open-Meteo 历史数据](https://open-meteo.com/en/docs/historical-weather-api)提供 ECMWF ERA5 再分析。使用仓库 2026-10-17 采集的本地逐日缓存，对照 12 月 12 日公开快照的来源 URL 和已发布月值。每座城市取同一代表点，包含 2023-01-01 至 2025-12-31 的 1,096 个 UTC 日。16 座亚洲城市合计 17,536 个样本日，复核 192 组月均温、平均日高温和月降水量。选样要求有完整的同源日记录，另考虑国内和东南亚常用的对比组合。其余 334 座城市仍可查看月数据。

按 [Climdex 湿日定义](https://www.climdex.org/learn/indices/)，日降水 1 毫米起计，另提供 10 毫米门槛。数字 0、1、2 依次代表不足 1、达到 1 但不足 10、达到 10 毫米。每串从当月首日排到末日，只存分档。每月降水量为三年同月的总量除以三，温度按样本日平均。日降水包含雨雪，不能推断降水时段、路面积水或体验。三年同月合计不能当成下一次旅行的下雨概率。

| 城市 | 2023 / 24 / 25 一月各有几天 ≥ 1 mm | 三个一月 ≥ 10 mm | 一月平均降水 mm | 三个八月 ≥ 1 mm |
| --- | --- | ---: | ---: | ---: |
<!-- observations:start -->
| 清迈 | 0 / 2 / 0 | 0 | 1.50 | 71 |
| 岘港 | 19 / 21 / 16 | 17 | 164.87 | 48 |
| 普吉 | 11 / 4 / 4 | 1 | 22.17 | 75 |
| 乌布 | 25 / 27 / 31 | 39 | 307.33 | 32 |
| 曼谷 | 2 / 3 / 0 | 0 | 4.90 | 61 |
| 槟城 | 20 / 20 / 12 | 14 | 128.03 | 77 |
| 吉隆坡 | 25 / 28 / 25 | 22 | 238.53 | 80 |
| 河内 | 3 / 17 / 3 | 3 | 37.07 | 76 |
| 厦门 | 9 / 7 / 0 | 0 | 21.83 | 70 |
| 深圳 | 8 / 3 / 2 | 0 | 17.07 | 77 |
| 昆明 | 2 / 9 / 10 | 4 | 34.67 | 82 |
| 大理 | 0 / 4 / 5 | 0 | 10.70 | 86 |
| 万宁 | 7 / 14 / 3 | 0 | 23.53 | 53 |
| 泉州 | 8 / 5 / 0 | 0 | 13.90 | 70 |
| 清莱 | 0 / 6 / 0 | 0 | 7.47 | 85 |
| 大叻 | 13 / 0 / 2 | 4 | 46.80 | 83 |
<!-- observations:end -->

[岘港市旅游门户](https://danangfantasticity.com/en/weather-da-nang)把一月至八月列为旱季，另提及年初细雨。季节描述范围比城市代表点广。两条署名经验仅用于说明日内差异。阅读了 [Conscious-Way-6419 的清迈原帖正文](https://www.reddit.com/r/chiangmai/comments/1ve3tbl/)，以及[岘港一月问答](https://www.reddit.com/r/DaNang/comments/1ht5jaa/)首屏主帖和 [Alarming-Air-9833 两晚的回复](https://www.reddit.com/r/DaNang/comments/1ht5jaa/comment/m5cbaff/)。没有看图片或翻页统计评论。同行人数和住宿费用未核，房型也不详。两晚的体感不能代表一月。

## 一张日票能用到几点

下列资料于 2026-12-27 查阅门店原页，按当地时间记录。原文未明确有效期、税费或预约余量的项目保留未知。按普通工作日提前入场、北京时间 20:00 至 20:30 推算，清迈和岘港比北京慢一小时，槟城相同。没有购买、联系商家或现场验证。

| 城市与运营方 | 原文范围与适用条件 |
| --- | --- |
| 清迈 [RealSpace](https://realspacecm.com/day-pass) | 自家日票 300 泰铢，9 点至午夜，含显示器和电话亭。未采用它对同行的报价。 |
| 清迈 [Yellow 价目表 PDF](https://www.yellowincubator.com/_files/ugd/978bc6_db8b9f05b8d644d8866717c913933269.pdf) | 访客日票标示 319 泰铢，9 至 18 点。周票标全天。表内有划线促销，未确认有效期。 |
| 清迈 Alt [工作区](https://www.altcoliving.com/alt-chiangmai/work/) 与 [FAQ](https://www.altcoliving.com/alt-chiangmai/faq/) | 访客价格区工作日到 21 点，问答说日票周票周一至周六到 18 点。保留两种说法，不判定晚间可用。 |
| 岘港 [Enosta Space](https://enostaspace.com/co-working) | 共享工位 110,000 越南盾一天。一号店周一至周五 8:00 至 18:30，周六到 17 点。其他分店另列。 |
| 岘港 [Space A](https://spacea-danang.com/pricing/) | 单日 250,000 越南盾，周一至周六 8 点至 20 点。月卡页内金额不一致，未引用。 |
| 岘港 [Coworking Danang](https://coworkingdanang.com/) | 日票 280,000 越南盾，8 点至午夜。访客与日票持有者的入场时间分列。周月会员首次开通需在 8 点至 17 点到店。两间单人通话间在店内预约。 |
| 岘港 Seaview [价目与入场](https://seaviewcoworkingdanang.com/packages/) 和 [自助说明](https://seaviewcoworkingdanang.com/about/) | 日票 135,000 越南盾。酒店一楼前台领卡与非值班时段诚信箱两种说明并存，未假设夜间一定能自行上楼。 |
| 槟城 [Settlements](https://settlements.work/coworking/) | 30 林吉特一天或 110 林吉特五天，仅工作日 9 至 17 点。流动工位月票 320 林吉特，全天进出。 |

清迈 [Baannoi](https://www.baannoinornmuan.com/en/monthly-stay/) 标准房的旺季月租为 15,000 泰铢，押金一个月，入住前共需 30,000 泰铢。另计每人每月 200 泰铢水费和每度 8 泰铢电费。跨季需提供日期另询。押金不并入月花费。

## 复算与展示

在 web 目录运行 `python3 scripts/collect-rain-calendar.py --check`，缺本机缓存时可加 `--fetch` 按原公开 URL 获取缺失项。上游修订导致月值不同会停止生成。公开数据采用 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)，本站计算月均与逐日分档，未分发原始响应。

`node scripts/build-rain-guide.mjs --check` 校对文章数据、默认日历和 README 图。分享预览是同一 SVG 的 1200 × 630 浏览器渲染。参考 [Observable Plot 的逐格编码](https://observablehq.com/plot/marks/cell)把日期放在固定位置，借鉴 [OWID Grapher](https://github.com/owid/owid-grapher) 把所选条件保存在链接里。GitHub 需要静态可读，网站也需要无脚本初始结果，所以直接输出 SVG 和 HTML，无外部图表运行时。
