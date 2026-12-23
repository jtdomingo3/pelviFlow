import * as FileSystem from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { buildDoctorCsv, buildPeriodSummary } from '../logic/progression';
import { DailyCheckIn, ProgramProgress, WorkoutLog } from '../types';
import { withLockSuppression } from './lockGuard';

function escapeHtml(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function exportDoctorPdf(
  logs: WorkoutLog[],
  checkIns: DailyCheckIn[],
  progress: ProgramProgress,
  today: string,
  days: 30 | 90 | 180
): Promise<{ uri: string; shared: boolean }> {
  const s = buildPeriodSummary(logs, checkIns, today, days);
  const maxPdfRows = 180;
  const rowsToShow = s.checkIns.slice(-maxPdfRows).reverse();
  const truncatedCount = Math.max(0, s.checkIns.length - rowsToShow.length);
  const recentRows = rowsToShow
    .map(
      (c) => `
      <tr>
        <td>${c.date}</td>
        <td>${c.pelvicPain}/10</td>
        <td>${c.buttockPain}/10</td>
        <td>${c.ejaculatedToday ? 'Yes' : 'No'}</td>
        <td>${c.libidoLevel}/5</td>
        <td>${c.ejaculatoryComfort !== null ? `${c.ejaculatoryComfort}/5` : '—'}</td>
        <td>${c.sittingHours}h / ${c.walkMinutes}m</td>
        <td>${escapeHtml(c.notes || '')}</td>
      </tr>`
    )
    .join('');

  const html = `
  <!DOCTYPE html>
  <html>
    <head>
      <meta charset="utf-8" />
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #1E2923; padding: 28px; background: #F8FAF9; }
        .header { border-bottom: 3px solid #1B4332; padding-bottom: 14px; margin-bottom: 22px; }
        h1 { margin: 0; color: #1B4332; font-size: 24px; }
        .sub { color: #4A5D52; font-size: 13px; margin-top: 4px; }
        .grid { display: flex; flex-wrap: wrap; gap: 12px; margin-bottom: 20px; }
        .card { background: #FFFFFF; border: 1px solid #DCE6DF; border-radius: 10px; padding: 12px 16px; min-width: 140px; flex: 1; }
        .label { font-size: 11px; color: #6E8276; text-transform: uppercase; letter-spacing: 0.5px; }
        .val { font-size: 22px; font-weight: 700; color: #1B4332; margin-top: 4px; }
        .note-box { background: #D8F3DC; border-radius: 10px; padding: 12px 16px; margin-bottom: 20px; font-size: 13px; }
        table { width: 100%; border-collapse: collapse; background: #FFFFFF; font-size: 11px; }
        th { background: #1B4332; color: #F8FAF9; text-align: left; padding: 8px; }
        td { border-bottom: 1px solid #DCE6DF; padding: 7px 8px; }
        .footer { margin-top: 22px; font-size: 11px; color: #6E8276; }
      </style>
    </head>
    <body>
      <div class="header">
        <h1>PelviFlow — Doctor Visit Summary (${days}-Day Report)</h1>
        <div class="sub">Period: ${s.start} to ${s.end} • Current Program Status: Phase ${progress.currentPhase}, Week ${progress.currentWeek} of 24</div>
      </div>

      <div class="grid">
        <div class="card"><div class="label">Adherence</div><div class="val">${s.adherencePct}%</div><div class="sub">${s.uniqueWorkoutDays} active days (${s.sessionsCompleted} sessions)</div></div>
        <div class="card"><div class="label">Avg Pelvic Pain</div><div class="val">${s.avgPelvicPain ?? '—'}/10</div><div class="sub">${s.checkInCount} daily logs</div></div>
        <div class="card"><div class="label">Avg Buttock Pain</div><div class="val">${s.avgButtockPain ?? '—'}/10</div><div class="sub">${s.postEjacFlares} post-ejac flares</div></div>
        <div class="card"><div class="label">Avg Libido</div><div class="val">${s.avgLibido ?? '—'}/5</div><div class="sub">Comfort: ${s.avgEjaculatoryComfort ?? '—'}/5</div></div>
      </div>

      <div class="note-box">
        <strong>Clinical Progression Notes:</strong><br/>
        • Total guided mobility/relaxation time: <strong>${s.totalMinutes} min</strong><br/>
        • Flare-up days (pain ≥ 5/10): <strong>${s.flareUpDays}</strong><br/>
        • Avg daily sitting / brisk walking: <strong>${s.avgSittingHours ?? '—'} hrs</strong> / <strong>${s.avgWalkMinutes ?? '—'} min</strong><br/>
        • Phase 3 (coordination) gate status: <strong>${progress.phase3Unlocked ? 'Unlocked' : 'Locked for safety'}</strong> (${progress.phase3UnlockReason})
      </div>

      <h3 style="color:#1B4332; font-size: 15px; margin-bottom: 8px;">Symptom Log (${rowsToShow.length}${truncatedCount > 0 ? ` latest of ${s.checkIns.length}` : ''} Entries)</h3>
      <table>
        <thead>
          <tr>
            <th>Date</th>
            <th>Pelvic</th>
            <th>Buttock</th>
            <th>Ejac?</th>
            <th>Libido</th>
            <th>Comfort</th>
            <th>Sit / Walk</th>
            <th>Notes</th>
          </tr>
        </thead>
        <tbody>
          ${recentRows || '<tr><td colspan="8">No check-ins recorded during this period.</td></tr>'}
        </tbody>
      </table>

      <div class="footer">
        Generated offline by PelviFlow. This summary reflects self-logged home mobility and symptom data for discussion with a urologist or pelvic floor physical therapist.
      </div>
    </body>
  </html>`;

  const { uri } = await Print.printToFileAsync({ html });
  const canShare = await Sharing.isAvailableAsync();
  if (canShare) {
    await withLockSuppression(() =>
      Sharing.shareAsync(uri, {
        mimeType: 'application/pdf',
        dialogTitle: `Share PelviFlow ${days}-Day Doctor Report`,
        UTI: 'com.adobe.pdf',
      })
    );
  }
  return { uri, shared: canShare };
}

export async function exportDoctorCsv(
  logs: WorkoutLog[],
  checkIns: DailyCheckIn[],
  today: string,
  days: 30 | 90 | 180
): Promise<string> {
  const csv = buildDoctorCsv(logs, checkIns, today, days);
  const fileUri = `${FileSystem.documentDirectory}pelviflow-report-${days}d-${today}.csv`;
  await FileSystem.writeAsStringAsync(fileUri, csv, {
    encoding: FileSystem.EncodingType.UTF8,
  });
  const canShare = await Sharing.isAvailableAsync();
  if (canShare) {
    await withLockSuppression(() =>
      Sharing.shareAsync(fileUri, {
        mimeType: 'text/csv',
        dialogTitle: `Share PelviFlow ${days}-Day CSV`,
      })
    );
  }
  return fileUri;
}

export async function shareJsonBackupFile(jsonString: string, today: string): Promise<string> {
  const fileUri = `${FileSystem.documentDirectory}pelviflow-backup-${today}.json`;
  await FileSystem.writeAsStringAsync(fileUri, jsonString, {
    encoding: FileSystem.EncodingType.UTF8,
  });
  const canShare = await Sharing.isAvailableAsync();
  if (canShare) {
    await withLockSuppression(() =>
      Sharing.shareAsync(fileUri, {
        mimeType: 'application/json',
        dialogTitle: 'Export PelviFlow Backup JSON',
      })
    );
  }
  return fileUri;
}
