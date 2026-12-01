-- Reviewed incremental update, never an initialization seed.
-- Before remote use: back up D1 and verify both program preimages against the
-- reviewed public baseline. D1 file imports supply their own transaction.
-- Historical sources, prices, city budgets and scores remain untouched.
INSERT OR IGNORE INTO sources(id,url,publisher,title,kind,license,accessed_at)
VALUES('mdec:derantau:faq-v11:20261201','https://www.mdec.my/api/media/file/DE-Rantau_Pass_FAQ_Version-11_%2029102026.pdf','MDEC','DE Rantau FAQ v11：收入、期限、国籍与地域','official',NULL,'2026-12-01');
INSERT OR IGNORE INTO sources(id,url,publisher,title,kind,license,accessed_at)
VALUES('mdec:derantau:enhanced:20261201','https://www.mdec.my/api/media/file/Enhanced-DERantau-Pass%20Framework-FAQ-v1_%20NM.pdf','MDEC','DE Rantau增强框架：2026-12-01生效与逐次续签','official',NULL,'2026-12-01');

UPDATE visa_programs
SET stay_text='首期3—12个月，最多三次各至多12个月续签；合计至多48个月，逐次审批',
    amount=CASE id WHEN 'MY-DERANTAU-TECH' THEN 36000 ELSE 60000 END,
    financial_rule=CASE id
      WHEN 'MY-DERANTAU-TECH' THEN '2026-12-01起新申请及续签：科技及数字职业年收入最低36,000美元；材料段落另用大于号，临界金额需向MDEC确认'
      ELSE '非技术职业年收入最低60,000美元；适用职业须符合FAQ清单，续签按提交时规则审查' END,
    restriction=restriction || '；第二次续签（第三年）须提交Renewal Eligibility Report（RER）及证明材料，逐次审批',
    verification='已核读官方FAQ v11及增强框架；申请提交未实测，续签非自动批准',
    source_id='mdec:derantau:enhanced:20261201',
    source_published_at=NULL,
    effective_at='2026-12-01',
    checked_at='2026-12-01'
WHERE country_id='MY'
  AND source_id='3adc1a2bf778558a5782'
  AND checked_at='2026-10-17'
  AND ((id='MY-DERANTAU-TECH' AND amount=24000)
    OR (id='MY-DERANTAU-NONTECH' AND amount=60000));
