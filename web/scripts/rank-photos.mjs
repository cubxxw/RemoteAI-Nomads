import {mkdir, readFile, readdir, unlink, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import sharp from 'sharp';

// Package only the published selection. Keep the original framing and credit.
export async function buildRankPhotos(root='public') {
  const catalog=JSON.parse(await readFile(join(root,'published-pages/rankings.json'),'utf8'));
  const dir=join(root,'rank-photos');
  const names=new Set();
  await mkdir(dir,{recursive:true});
  for (const {photo} of catalog) {
    const name=photo?.match(/^\/images\/(city-[a-z0-9-]+\.webp)$/)?.[1];
    if (!name || names.has(name)) continue;
    const source=sharp(join(root,'images',name)).resize({width:480,withoutEnlargement:true});
    let bytes=await source.webp({quality:72}).toBuffer();
    if (bytes.length>30000) bytes=await source.webp({quality:54}).toBuffer();
    await writeFile(join(dir,name),bytes);
    names.add(name);
  }
  for (const name of await readdir(dir)) {
    if (/^city-[a-z0-9-]+\.webp$/.test(name) && !names.has(name)) await unlink(join(dir,name));
  }
}
