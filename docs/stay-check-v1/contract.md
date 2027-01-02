# 停留日期核对契约（stay-check-v1）

- 版本：契约 `1`，向量 `1.0.0`，共 25 条合成算例（S01–S14，含后缀子例）
- 默认年份：2027（仅 `MM-DD` 输入补年；S06、S07 显式写跨年/闰年）
- 共同输出词表：`invalid`、`needs_review`、`over`、`at_limit`、`within`
- 向量散列（[cases.json](cases.json) 原始字节 SHA-256）：`67d60a4c95aab6d608f86ca28f003a32a678ff3f0f22f7bc6a004de417a6bfc1`
- 本目录只交付短规范、机器可读向量、离线校验器与小型测试；不改 Web、iOS、正式数据或其他仓库，不新增政策声明，不使用真实个人行程。

## 为什么区分入境有效期与停留期

[入境、远程工作与税务分开核对](../../guides/entry-and-work.md)要求把入境资格、境内活动许可和税务责任分开核对；[签证有效期和停留期](../../web/content/editorial-50/permission-tools.json)（第 34 篇 `visa-validity-and-stay`）也明确区分“这份签证可在什么窗口内使用”与“本次获准停留到什么时候”。因此本契约把入境截止日与停留额度分开建模：仅确认“只限入境使用”时，入境截止日只核对入境日，不截短停留天数；只有另行明确确认离境上限时，才作为独立约束参与核对。本契约只复用已有说明来解释字段为何分开，不把上述资料改写成新的规则或裁决。

## 模式、前提与日期口径

- **首屏只数天数（span_only）**：仅需有效日期，按当地公历直接得到含首尾跨度（`count_span_days`），不要求额度确认，不输出额度结论。
- **额度试算（quota）**：计算额度前必须逐项明确确认：①本次上限或同一许可内固定总上限；②正整数天数；③入离境日都计入（含首尾）；④历史完整（固定总额需明确已用天数与同一许可；单次明确不适用）；⑤有效期用途（仅限入境使用、已确认离境上限或不涉及有效期）。任一未确认都输出 `needs_review`，不替用户勾选，不按城市或护照标签推断。
- **计划与实绩分开**：`input.mode` 为 `plan` 或 `actual`；`history_records` 中每条记录必须标 `kind: actual`。计划试算不写入实际历史；每次评估都是纯函数、无跨次状态，连续改期试算不累加。
- **日期**：一律按当地公历 `YYYY-MM-DD`（向量允许 `MM-DD` 并补默认年）。跨度只用日历日期差 `(exit - entry).days + 1`，禁止用经过的秒数除 86400；时区/夏令时只影响当地时刻，不改变当地日历日期计数（S08）。
- **表达边界**：确定性结果必须标明“按你确认的条件试算”，并带“非官方裁决”；`within` 仅表示在已填天数内。输出不出现合规、允许入境、可入境、保证通关、用尽等裁决词；待核时不显示余量、最晚日期或“已达上限”等确定性判断。

## 输出模型

| 字段 | 含义 |
|---|---|
| `id` / `mode` | 用例编号；`plan` 或 `actual` |
| `status` | `invalid`（输入无效）、`needs_review`（待核或不支持）、`over`（超出已确认上限/约束）、`at_limit`（已达所填上限，余 0）、`within`（仅在已填天数内） |
| `entry_date` / `exit_date` / `time_zone` | 规范化后的日期与原时区标签；无效日期可为 null |
| `span_days` | 含首尾天数；计日口径未确认、日期无效或上限/已用天数无效时为 null |
| `remaining_days` | 所填额度剩余天数；超额度时为 0；待核/无效时 null |
| `over_by_days` | 超出已确认约束的天数；未超为 0；待核/无效时 null |
| `latest_departure_date` | 同时满足所填额度与已确认离境上限的最晚离境日；无可用日期或待核/无效时 null |
| `missing` / `unsupported` / `reasons` | 缺失确认项、不支持类型、状态原因码（含首次冲突原因） |
| `conflicts` / `first_conflict_date` | 已确认约束的冲突列表（按日期排序，附原因）与首次冲突日期；首次冲突日为该已确认约束被突破的首个计划日期 |
| `premise` / `message` | 试算前提与中文结果句；所有结论带“非官方裁决” |
| `review` | 待核/复核入口提示；确定性结果为空 |

状态优先级：输入日期或上限无效 → `invalid`；有不支持规则、历史重复/重叠、未确认项 → `needs_review`（已确认的独立约束冲突，例如另有明确离境上限，S12/S12c，仍写入 `conflicts`、`first_conflict_date` 与 `reasons`，不被未知项覆盖；额度超限判断只在五项确认齐备后计算）；全部确认且无独立冲突 → `over` / `at_limit` / `within`。信息不完整时只给已知跨度、缺项与复核入口，其余确定性字段为 null。

## 口径与反例

- **固定总额（fixed_total）**：必须明确 `used_days`、`same_permission: true` 与已确认历史；剩余额度 = 上限 − 已用。连续改期只按当次输入重算，不累加。
- **单次（single_entry）**：历史必须明确“不适用”；额度即本次上限。
- **不支持按固定额度推算的规则**：滚动 90/180、不同辖区额度相加、延期仅申请（`rolling_window`、`cross_jurisdiction_sum`、`pending_extension`）一律 `needs_review`，只给已知跨度与复核入口。
- **历史查重（S14）**：给出实际记录列表时先查重复/重叠，冲突日与原因显式返回，不静默双计；页面只接受一个历史汇总数时不能假装查重，未确认已去重则 `needs_review` 并提示确认，确认已去重后才按汇总继续（S14d）。
- **无可用日期（S10）**：已用等于上限后继续一天即超 1 天，`latest_departure_date` 为 null，不输出入境前一日作为可用离境日。
- **入口边界**：倒序日期或 2027-02-29 等无效公历日期返回 `invalid`，无先前结果残留（S09a/S09b）。

## 算例矩阵

| 编号 | 模式 | 期望状态 | 关键期望 |
|---|---|---|---|
| S01 | plan | over | 13 天，超 1 天，边界/最晚离境 2027-03-17，首次冲突 2027-03-18 |
| S02 | plan | at_limit | 12 天，余 0，最晚离境 2027-03-17 |
| S03 | plan | within | 11 天，余 1，最晚离境 2027-03-17，试改不累加 |
| S04 | plan | at_limit | 单次 1 天，07-02 当天进出 1 天，余 0 |
| S04a | actual | at_limit | 同 S04 日期记为实绩，模式仍分开、不写计划历史 |
| S05 | plan | over | 单次 30 天，01-01 至 01-31 共 31 天，超 1，最晚 01-30 |
| S06 | plan | at_limit | 2028-02-28 至 03-01 含首尾 3 天，余 0 |
| S07 | plan | at_limit | 2026-12-31 至 2027-01-02 含首尾 3 天，余 0 |
| S08 | plan | at_limit | 纽约 2027-03-13 至 03-15 跨夏令时仍 3 天 |
| S09a | plan | invalid | 倒序日期，`invalid_date_range`，无残留字段 |
| S09b | plan | invalid | 2027-02-29，`invalid_calendar_date`，无残留字段 |
| S10 | plan | over | 已用等于上限再 1 天，超 1，无可用日期（不输出 03-05） |
| S11a | plan | needs_review | S02 但有效期用途未确认，跨度 12 天，缺 `validity_scope`，不显示用尽 |
| S11b | plan | needs_review | S02 但历史未确认，跨度 12 天，缺 `history` |
| S11c | plan | needs_review | S02 但计日口径未确认，不给天数，缺 `day_counting` |
| S12a | plan | within | 仅限入境截止 03-08，跨度 5 天，单次 10 天余 5，最晚 03-15，不截短 |
| S12b | plan | over | 另确认离境上限 03-09，独立冲突 03-10，最晚 03-09，首次冲突 03-10 |
| S12c | plan | needs_review | 缺历史待核，同时保留独立冲突 03-10（首次冲突日） |
| S13a | plan | needs_review | 滚动 90/180，不支持按固定额度推算 |
| S13b | plan | needs_review | 不同辖区相加，不支持按固定额度推算 |
| S13c | plan | needs_review | 延期仅申请，不支持按固定额度推算 |
| S14a | plan | needs_review | 历史记录重复，首次冲突 2027-01-10，不双计 |
| S14b | plan | needs_review | 历史记录重叠，首次重叠 2027-01-12，不双计 |
| S14c | plan | needs_review | 仅汇总数且未确认已去重，提示确认 |
| S14d | plan | at_limit | 汇总数已确认去重，12 天余 0，最晚 03-17 |

## 运行与反例命令

在仓库根目录离线运行（仅 Python 标准库）：

```bash
# 正常：复算并核对全部期望，输出向量散列，退出码 0
python3 docs/stay-check-v1/verify.py
# 离线小型测试（含重复键、重复用例 ID、缺字段、缺例、错一日、临时改坏副本等反例）
python3 docs/stay-check-v1/test_stay_check_v1.py -v

# 反例：在临时副本故意把 S01 的期望跨度改错一天，原件不动，校验器须非零退出
tmp="$(mktemp -d)"
cp docs/stay-check-v1/cases.json "$tmp/cases.json"
python3 - "$tmp/cases.json" <<'PY'
import json, sys
path = sys.argv[1]
doc = json.load(open(path, encoding="utf-8"))
doc["cases"][0]["expected"]["span_days"] = 12
open(path, "w", encoding="utf-8").write(json.dumps(doc, ensure_ascii=False, indent=2))
PY
python3 docs/stay-check-v1/verify.py --cases "$tmp/cases.json"
echo "exit=$?（应为 1）"
rm -rf "$tmp"
```

## 本次实测结果

- `python3 docs/stay-check-v1/verify.py`：`OK: 25 cases verified; version=1.0.0; contractVersion=1; vector_sha256=67d60a4c95aab6d608f86ca28f003a32a678ff3f0f22f7bc6a004de417a6bfc1`（退出码 0）。
- `python3 docs/stay-check-v1/test_stay_check_v1.py -v`：26 项测试全部通过（退出码 0）。
- 临时副本把 S01 期望 `span_days` 改为 12：退出码 1，输出 `FAIL S01: span_days: expected 12, computed 13 (off-by-one day)`，原件未动。
- 仓库既有门禁：`unittest discover -s tests` 100 项通过，`check_data.py`、`check_links.py --exclude web`、`check_reading.py --guide guides/destination-notes.md`、`git diff --check` 均通过。

## 校验边界

向量校验只证明合成算例上的契约口径与离线复算一致，以及反例会以非零退出暴露；它不等于真实政策合规判断，也不是网页或 iOS 端上的真实验收。本轮不改网页/iOS 代码，端上验收未执行，需由对应端另行接入并验证。
