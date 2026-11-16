import { revalidateTag, unstable_cache } from 'next/cache.js';
import { prisma } from './prisma.js';
import { ASSETS_KEY, SETTING_DEFAULTS } from './settings-defaults.js';

export async function getSettings(keys, db = prisma) {
  const rows = await db.setting.findMany({ where: { key: { in: keys } } });
  const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return Object.fromEntries(keys.map((k) => [k, { ...(SETTING_DEFAULTS[k]?.value ?? {}), ...(map[k] ?? {}) }]));
}

async function readAssets(db) {
  const row = await db.setting.findUnique({ where: { key: ASSETS_KEY } });
  return { stamp: row?.value?.stamp ?? '', signature: row?.value?.signature ?? '' };
}

// Stempel & tanda tangan ±80 KB: disimpan di Data Cache Next.js agar tidak dibaca ulang dari
// database setiap cetak invoice (hemat egress Supabase). Dibuang saat diubah di Pengaturan.
const ASSETS_TAG = 'invoice-assets';
const cachedAssets = unstable_cache(() => readAssets(prisma), [ASSETS_TAG], { tags: [ASSETS_TAG], revalidate: 7 * 86400 });

/** Stempel & tanda tangan (data URL). Jangan dikirim ke klien kecuali halaman cetak/pengaturan. */
export async function invoiceAssets(db = prisma, { fresh = false } = {}) {
  if (fresh || db !== prisma) return readAssets(db);
  try {
    return await cachedAssets();
  } catch {
    return readAssets(prisma); // di luar runtime Next.js (skrip) tidak ada Data Cache
  }
}

export function invoiceAssetsChanged() {
  try { revalidateTag(ASSETS_TAG, { expire: 0 }); } catch { /* di luar runtime Next.js */ }
}
