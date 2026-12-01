import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
const delta=await readFile(new URL('../data/updates/2026-12-01-de-rantau.sql',import.meta.url),'utf8');

test('December DE Rantau delta preserves history, unrelated programs and repeat-import behavior',()=>{
 const db=new DatabaseSync(':memory:');
 try{
  db.exec(`CREATE TABLE sources(id TEXT PRIMARY KEY,url TEXT,publisher TEXT,title TEXT,kind TEXT,license TEXT,accessed_at TEXT);
   CREATE TABLE visa_programs(id TEXT PRIMARY KEY,country_id TEXT,stay_text TEXT,amount REAL,financial_rule TEXT,restriction TEXT,verification TEXT,source_id TEXT REFERENCES sources(id),source_published_at TEXT,effective_at TEXT,checked_at TEXT);
   INSERT INTO sources(id,url,accessed_at) VALUES('3adc1a2bf778558a5782','https://www.mdec.my/api/media/file/DE-Rantau_Pass_FAQ_v10.pdf','2026-10-17');
   INSERT INTO visa_programs(id,country_id,amount,source_id,checked_at) VALUES
    ('MY-DERANTAU-TECH','MY',24000,'3adc1a2bf778558a5782','2026-10-17'),
    ('MY-DERANTAU-NONTECH','MY',60000,'3adc1a2bf778558a5782','2026-10-17'),
    ('MY-SARAWAK','MY',24000,'3adc1a2bf778558a5782','2026-10-17');
   UPDATE visa_programs SET restriction='保留原有地域与配偶工作限制';`);
  const oldSource=db.prepare('SELECT * FROM sources').get(),other=db.prepare("SELECT * FROM visa_programs WHERE id='MY-SARAWAK'").get();
  db.exec(delta);
  const tech=db.prepare("SELECT * FROM visa_programs WHERE id='MY-DERANTAU-TECH'").get();
  const nontech=db.prepare("SELECT * FROM visa_programs WHERE id='MY-DERANTAU-NONTECH'").get();
  assert.equal(tech.amount,36000);assert.equal(nontech.amount,60000);
  for(const row of [tech,nontech]){assert.match(row.stay_text,/48个月/);assert.equal(row.effective_at,'2026-12-01');assert.equal(row.checked_at,'2026-12-01');assert.equal(row.source_published_at,null);assert.match(row.restriction,/^保留原有地域与配偶工作限制；/);assert.match(row.restriction,/第二次续签.*RER/);assert.equal(row.source_id,'mdec:derantau:enhanced:20261201');}
  assert.deepEqual(db.prepare('SELECT * FROM sources WHERE id=?').get(oldSource.id),oldSource);
  assert.deepEqual(db.prepare("SELECT * FROM visa_programs WHERE id='MY-SARAWAK'").get(),other);
  const after=db.prepare('SELECT * FROM visa_programs ORDER BY id').all();
  const changed=db.prepare('SELECT total_changes() AS n').get().n;db.exec(delta);
  assert.equal(db.prepare('SELECT total_changes() AS n').get().n,changed);
  assert.deepEqual(db.prepare('SELECT * FROM visa_programs ORDER BY id').all(),after);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
 }finally{db.close();}
});
