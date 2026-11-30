// The backend writes notifications in English. These rules show the ones a student receives in Arabic;
// anything not listed here is shown as it came.
const ATTENDANCE_AR = { PRESENT: 'حاضر', ABSENT: 'غائب', LATE: 'متأخر', EXCUSED: 'غائب بعذر' };
const ASSIGNMENT_AR = { ACTIVE: 'جارٍ', COMPLETED: 'مكتمل', CANCELLED: 'ملغى' };
const REPORT_RESULT_AR = { approved: 'تم اعتماده', rejected: 'تم رفضه — عدّله وأعد إرساله', submitted: 'قيد المراجعة' };
const PROVIDER_REPORT_AR = {
  'an approval report': 'إفادة جهة التدريب',
  'an absence warning': 'إنذار غياب',
  'a visit report': 'تقرير زيارة',
  'a report': 'تقريراً',
};

// "Tech Solutions Co." + "." would end with two dots
const org = (name) => name.replace(/\.+$/, '');

const RULES = [
  [/^New task from (.+?): (.+)$/, (who, title) => `مهمة جديدة من ${who}: ${title}`],
  [/^Your application was approved$/, () => 'تم قبول طلبك.'],
  [/^You have been placed at (.+?): (.+)$/, (o, title) => `تم تعيينك للتدريب في ${org(o)}: ${title}`],
  [/^Your training assignment is now (\w+)$/, (s) => `حالة تدريبك الآن: ${ASSIGNMENT_AR[s] || s}`],
  [/^Your attendance on (\S+) was marked (\w+)$/, (d, s) => `تم تسجيل حالتك يوم ${d}: ${ATTENDANCE_AR[s] || s}`],
  [/^Your (academic )?supervisor added a note/, () => 'أضاف المشرف الأكاديمي ملاحظة على تدريبك.'],
  [/^Your final training grade has been published: (.+)$/, (g) => `تم نشر درجتك النهائية في التدريب: ${g}`],
  [
    /^Your training organization sent (.+?): (.+)$/,
    (label, title) => `أرسلت جهة التدريب ${PROVIDER_REPORT_AR[label] || label}: ${title}`,
  ],
  [/^Your report "(.+)" was (\w+)$/, (title, s) => `تقريرك «${title}» ${REPORT_RESULT_AR[s] || s}`],
  [
    /^You were nominated by the university for "(.+)" at (.+)\. Waiting/,
    (title, o) => `رشّحك المشرف الأكاديمي لفرصة «${title}» في ${org(o)}. بانتظار قرار جهة التدريب.`,
  ],
  [
    /^Congratulations! Your application for "(.+)" at (.+) was approved\.$/,
    (title, o) => `مبروك! تم قبول طلبك لفرصة «${title}» في ${org(o)}.`,
  ],
  [/^Your application for "(.+)" at (.+) was rejected\.$/, (title, o) => `تم رفض طلبك لفرصة «${title}» في ${org(o)}.`],
];

export function notificationText(message) {
  for (const [re, fn] of RULES) {
    const m = message.match(re);
    if (m) return fn(...m.slice(1));
  }
  return message;
}

// Which tab a notification opens (matched on the original English text)
export function tabForNotification(message) {
  const m = message.toLowerCase();
  if (m.startsWith('new task from')) return 'tasks';
  if (m.includes('note')) return 'notes';
  if (m.includes('report') || m.includes('warning')) return 'reports';
  if (m.includes('attendance')) return 'attendance';
  if (m.includes('application') || m.includes('nominated') || m.includes('opportunit')) return 'opportunities';
  if (m.includes('grade') || m.includes('placed') || m.includes('assignment')) return 'dashboard';
  return null;
}
