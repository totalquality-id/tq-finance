import { prisma } from './prisma.js';

// Penjadwal malas lintas instance: Vercel menjalankan banyak instance berumur pendek, jadi
// penanda "terakhir jalan" disimpan di database (tabel Setting), bukan di memori.
let lastCheck = {};

/**
 * true bila instance ini mendapat giliran menjalankan tugas `key` (maksimal sekali per
 * `minutes` untuk semua instance). Pengecekan ke database dibatasi sekali per 5 menit per instance.
 */
export async function claimRun(key, minutes) {
  const now = Date.now();
  if (now - (lastCheck[key] ?? 0) < 5 * 60_000) return false;
  lastCheck = { ...lastCheck, [key]: now };
  const rows = await prisma.$queryRaw`
    INSERT INTO "Setting" (key, value, "updatedAt") VALUES (${key}, '{}'::jsonb, now())
    ON CONFLICT (key) DO UPDATE SET "updatedAt" = now()
    WHERE "Setting"."updatedAt" < now() - make_interval(mins => ${minutes}::int)
    RETURNING key`;
  return rows.length > 0;
}
