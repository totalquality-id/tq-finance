import { prisma } from '../prisma.js';
import { addDays, iso, today } from '../dates.js';
import { round2 } from '../domain/billing.js';
import { idr } from '../labels.js';
import { claimRun } from '../run-once.js';
import { getSettings } from '../settings.js';
import { followUpCandidates } from './invoices.js';
import { notifyRolesMany } from './notify.js';

const FINANCE = ['MANAJER_KEUANGAN', 'STAF_KEUANGAN'];

// Pemindaian pengingat penagihan: jatuh tempo, follow up (SOP H+3 setelah kirim), termin siap ditagih.
// Hanya kolom yang dipakai yang dibaca, dan semua notifikasi disimpan dalam satu perintah (hemat egress).
export async function runReminders(now = today()) {
  const { 'reminder.thresholds': th } = await getSettings(['reminder.thresholds']);
  const monthEnd = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0));
  const [due, follow, termins] = await Promise.all([
    prisma.invoice.findMany({
      where: { status: { in: ['UNPAID', 'PARTIAL'] }, dueDate: { lte: addDays(now, th.invoiceDueDays) } },
      select: { id: true, number: true, dueDate: true, total: true, paid: true, client: { select: { name: true } } },
    }),
    followUpCandidates({}, th.followUpDays, now),
    prisma.projectMilestone.findMany({
      where: { invoiceId: null, dueDate: { lte: monthEnd }, project: { status: 'AKTIF' } },
      select: { id: true, name: true, amount: true, dueDate: true, project: { select: { id: true, name: true, client: { select: { name: true } } } } },
    }),
  ]);
  const payloads = [
    ...due.map((i) => {
      const late = i.dueDate < now;
      return {
        type: 'INVOICE_DUE', severity: late ? 'DANGER' : 'WARNING',
        title: `${late ? 'Lewat jatuh tempo' : 'Akan jatuh tempo'}: ${i.number}`,
        body: `${i.client.name} — sisa ${idr(round2(Number(i.total) - Number(i.paid)))}, jatuh tempo ${iso(i.dueDate)}.`,
        link: '/invoices?q=' + encodeURIComponent(i.number), dedupeKey: `inv-${i.id}-${late ? 'late' : 'soon'}`, dueDate: i.dueDate,
      };
    }),
    ...follow.map((i) => ({
      type: 'FOLLOW_UP', severity: 'WARNING', title: `Follow up ${i.number}`,
      body: `${i.client.name} — dikirim ${iso(i.sentAt)}, belum lunas.`,
      link: '/invoices?q=' + encodeURIComponent(i.number), dedupeKey: `fu-${i.id}-${iso(i.nextFollowUpAt)}`,
    })),
    ...termins.map((m) => ({
      type: 'TERMIN_DUE', severity: m.dueDate < now ? 'WARNING' : 'INFO', title: `Termin siap ditagih: ${m.project.client.name}`,
      body: `${m.project.name} — ${m.name} ${idr(m.amount)}, rencana ${iso(m.dueDate)}.`,
      link: `/invoices?new=1&projectId=${m.project.id}&milestoneId=${m.id}`, dedupeKey: `termin-${m.id}`,
    })),
  ];
  return { created: await notifyRolesMany(prisma, FINANCE, payloads) };
}

/** Pemindaian malas saat halaman dibuka: maksimal sekali per jam untuk semua instance (cron harian tetap jalan). */
export async function maybeRunReminders() {
  try {
    if (await claimRun('reminder.lastRun', 60)) await runReminders();
  } catch (e) { console.error('reminders', e.message); }
}
