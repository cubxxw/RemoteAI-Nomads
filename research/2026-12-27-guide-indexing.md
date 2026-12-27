# 第 19 顿饭和第一场会

2026 年 12 月 27 日复核。读者搜「买菜做饭成本计算」或「分段行程时间估算」，要做的决定很具体。一个想知道值不值得多付房租，一个要回复同事几点能上线。两道题都需要读者自己的数字，适合单独成篇。至于工作日和周末怎么分摊咖啡钱，原来的文章就能讲清，保留原网址。

## 哪些数会改变答案

| 问题 | 可以复算的例子 | 要自己确认的条件 |
| --- | --- | --- |
| [带厨房多付多少钱合算](https://roamorrow.com/nomads/guides/kitchen-rent-break-even/) | 300 元房差加 60 元油盐。每次买菜 72 元够六顿，外食每顿 32 元。第 18 顿打平，第 19 顿要再买一份，第 21 顿又省 24 元。 | 假定退房时余料带不走，能按份买就把每次购买量改小。[盛捷](https://www.discoverasr.com/en/somerset-serviced-residence/singapore/somerset-clarke-quay-singapore/premier-king)和[雅诗阁](https://www.discoverasr.com/en/ascott-the-residence/singapore/ascott-raffles-place-singapore/studio-cutler-suite)的房型页供查厨具。[美国环保署](https://www.epa.gov/recycle/preventing-wasted-food-home)有按在家吃的顿数备菜的建议。 |
| [咖啡馆和工位](https://roamorrow.com/nomads/guides/working-from-cafes-cost/) | 16 个工作日，每天 44 元，另加往返 8 元。周末去四次，每次 28 元加往返 8 元。合计 976 元。 | 只把工作日换成工位，周末的 144 元仍要留着。[清迈 RealSpace](https://realspacecm.com/day-pass) 的日票条款另列，人民币算例与泰铢挂牌价分开。 |
| [到达当天开会](https://roamorrow.com/nomads/guides/arrival-meeting-time/) | 巴库当地 15:10 落地，出机场用 45 分钟，等车 20 分钟，坐车 30 分钟，到住处再花 25 分钟安顿。北京 21:30 的会只剩 20 分钟余量。 | 按 2027 年 1 月当地时间计算。四段耗时都是假设。北京会议日期以落地城市的日历日期为参照，跨午夜须选次日。 |

[外卖、外食和做饭](https://roamorrow.com/nomads/guides/food-options-monthly-cost/)按一个月的用餐安排来比。读者选好做饭顿数，再去算厨房房差。金额用分计算，时间用分钟，输入留在浏览器当前页面。关掉 JavaScript 仍能读到例子和来源。

## 四条到达路线

- [深圳机场地铁](https://www.szairport.com/szairport/ditie/zlm_tt.shtml)区分方向和终点站。[国际到达流程](https://www.szairport.com/szairport/gjddzy/Guides_common_tt.shtml)还要留出入境和提行李的时间。赶不上末班车再查[机场巴士](https://www.szairport.com/szairport/jcdb/zlm_tt.shtml)。
- [巴库机场快线](https://airport.az/en/transport/aero-express/)到 28 May 之后还要换乘。[地铁红线](https://metro.gov.az/en/about-lines/2)可核对到老城的两站路。
- [阿布扎比机场巴士](https://www.zayedinternationalairport.ae/en/parking-and-transport/transport/city-bus-routes-and-timetables)要看 A1 和 A2 各到哪里。市内往返再查 [Hafilat 刷卡办法](https://admobility.gov.ae/en/pb-bus-service/hafilat-how-to-use)和[通票适用范围](https://admobility.gov.ae/en/pb-bus-service/hafilat-passes-for-hc)。
- [达拉曼至费特希耶 48-25](https://ulasim.muttas.com.tr/hat/48-25-fethiye-otogar-dalaman-havalimani-439)到客运站。[Hipokampus 工位页](https://hipokampus.com.tr/en/co-standart/)和[价格页](https://hipokampus.com.tr/en/prices)写的开放时间有出入。早会前要让店家确认能进门的时间。

本次补查交通和工位，保留原月预算、汇率和取价日期。出行前应重查班次。时区参考 [IANA](https://www.iana.org/time-zones/tz-link)。[Luxon](https://github.com/moment/luxon/blob/master/docs/zones.md)把时刻和当地显示分开处理，[date-fns/tz](https://github.com/date-fns/tz)适合跨夏令时计算。这里仅覆盖一个月、四座城市，直接用运行环境的 Intl 核对偏移量。扩展到全年前需按日期处理时区。

## 文章覆盖怎么验

[文章目录](../web/data/article-catalog.json)中有 247 篇指南和两篇城市对比。[延伸阅读](../web/data/guide-next.json)按相邻问题手工挑选。[回归测试](../web/tests/trip-math.test.js)逐篇检查其他文章能否通过普通链接到达它。发布后在仓库根目录运行 [`node web/scripts/verify-article-index.mjs`](../web/scripts/verify-article-index.mjs)，核对线上响应和规范地址，检查站点地图是否漏收或重复列出文章。再查 Search Console 的网页索引报告。只把报告或网址检查明确显示已收录的地址记为已收录。[Google 关于重新抓取的说明](https://developers.google.com/search/docs/crawling-indexing/ask-google-to-recrawl)
