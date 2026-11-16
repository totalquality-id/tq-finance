// Data pengguna untuk validasi sesi (peran, status aktif, sessionVersion) pada setiap permintaan.
// Disimpan sebentar di memori instance (30 detik) agar tidak ada query database di setiap
// permintaan/prefetch (hemat egress). Perubahan pengguna menghapus entri di instance yang sama;
// instance lain mengikuti paling lambat 30 detik. Saat login selalu dibaca langsung (fresh).
const TTL = 30_000;
const memo = new Map();

export async function loadSessionUser(db, id, { fresh = false } = {}) {
  const hit = memo.get(id);
  if (!fresh && hit && Date.now() - hit.at < TTL) return hit.user;
  const user = await db.user.findUnique({
    where: { id },
    select: { id: true, name: true, email: true, role: true, isActive: true, sessionVersion: true },
  });
  if (memo.size > 500) memo.clear();
  memo.set(id, { user, at: Date.now() });
  return user;
}

export function forgetSessionUser(id) {
  memo.delete(id);
}
