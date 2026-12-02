/**
 * Presentation data: DELETES every record in the database, then creates a clean, realistic starting point
 * for presenting the platform. All dates are computed from the day the script runs, so run it again on the
 * morning of the presentation.
 *
 *   - the system administrator
 *   - د. فهد آل منصور: academic supervisor with NO students yet (to show the assignment step live)
 *   - عبدالرحمن اليامي: new student, not assigned to a supervisor yet (to show the full flow live)
 *   - د. منى القحطاني: academic supervisor of two trainees:
 *       ريان آل عباس  — in training for about two weeks (attendance, reports, tasks, activities, a note, a visit request)
 *       شهد الزهراني  — completed last semester (evaluation, final grade, employed after training)
 *   - three technology companies (training providers) with open opportunities, each with its training site
 *     on the map (attendance is accepted only near the site);
 *     شركة رؤى المستقبل للحلول التقنية is the one used in the presentation
 *
 * Usage:  npm run db:presentation -- --confirm
 * (without --confirm it only prints what it would do)
 *
 * The automated tests (npm run test:*) need the test accounts from `npm run db:seed`;
 * do not run them on the presentation database.
 */
require('dotenv').config();
const bcrypt = require('bcryptjs');
const { PrismaClient } = require('@prisma/client');
const { todayDate } = require('../src/utils/dates');
const { CRITERIA } = require('../src/modules/evaluations/criteria');

const prisma = new PrismaClient();
const PASSWORD = 'Coop@1448';

// ── dates (calendar dates at 00:00 UTC, like the @db.Date columns) ──
const TODAY = todayDate();
const addDays = (d, n) => new Date(d.getTime() + n * 864e5);
// a local Riyadh time (UTC+3) on a given calendar date
const at = (d, hh, mm) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), hh - 3, mm));
const isWorkDay = (d) => d.getUTCDay() <= 4; // Sunday..Thursday
const nextWorkDay = (d) => { let x = d; while (!isWorkDay(x)) x = addDays(x, 1); return x; };
const sundayOf = (d) => addDays(d, -d.getUTCDay());

// the current trainee started on the Sunday two weeks before this week
const TRAINING_START = addDays(sundayOf(TODAY), -14);

// ── accounts ──
const ADMIN = { name: 'إدارة التدريب التعاوني', email: 'coop.admin@nu.edu.sa', phone: '0175428000' };
const DEPARTMENT = 'الكلية التطبيقية - قسم الحاسب';
const SUPERVISORS = {
  fahd: { name: 'د. فهد سعيد آل منصور', email: 'f.almansour@nu.edu.sa', phone: '0553214870' },
  muna: { name: 'د. منى حسن القحطاني', email: 'm.alqahtani@nu.edu.sa', phone: '0559082714' },
};
const STUDENTS = {
  abdulrahman: { name: 'عبدالرحمن علي اليامي', universityId: '445102367', gpa: 4.21, phone: '0561847203' },
  rayan: { name: 'ريان ناصر آل عباس', universityId: '444101985', gpa: 4.05, phone: '0568310492', supervisor: 'muna' },
  shahad: { name: 'شهد محمد الزهراني', universityId: '444102214', gpa: 4.62, phone: '0547726185', supervisor: 'muna' },
};

const ORGANIZATIONS = {
  ruaa: {
    org: {
      name: 'شركة رؤى المستقبل للحلول التقنية', type: 'PRIVATE', sector: 'شركة تقنية', crNumber: '5950142873',
      city: 'نجران', contactEmail: 'training@ruaa-tech.sa', phone: '0175231140',
    },
    supervisor: { name: 'م. ريم عبدالله الشهري', email: 'training@ruaa-tech.sa', phone: '0540173396', position: 'مديرة التدريب والتطوير' },
  },
  sahaba: {
    org: {
      name: 'مؤسسة سحابة الجنوب لخدمات الحوسبة', type: 'PRIVATE', sector: 'اتصالات وتقنية', crNumber: '5950187402',
      city: 'نجران', contactEmail: 'training@sahabat-aljanoub.sa', phone: '0175239087',
    },
    supervisor: { name: 'أ. خالد مبارك آل سالم', email: 'training@sahabat-aljanoub.sa', phone: '0532847615', position: 'مدير البنية التحتية' },
  },
  wahat: {
    org: {
      name: 'شركة بيانات الواحة للتحليلات', type: 'PRIVATE', sector: 'شركة', crNumber: '1010938456',
      city: 'الرياض', contactEmail: 'careers@wahat-data.sa', phone: '0112874530',
    },
    supervisor: { name: 'أ. هند فهد العتيبي', email: 'careers@wahat-data.sa', phone: '0551938274', position: 'أخصائية استقطاب المواهب' },
  },
};

const TARGET = 'طلاب الكلية التطبيقية - قسم الحاسب';
// training sites on the map (attendance is accepted only within radiusMeters of the site)
const SITES = {
  ruaa: { latitude: 17.493012, longitude: 44.155218, radiusMeters: 300 },
  sahaba: { latitude: 17.505127, longitude: 44.170354, radiusMeters: 300 },
  wahat: { latitude: 24.713552, longitude: 46.675296, radiusMeters: 300 },
};
const nextStart = nextWorkDay(addDays(TODAY, 45));

const OPPORTUNITIES = {
  // last semester (completed)
  mobile: {
    org: 'ruaa', title: 'تدريب تعاوني في تطوير تطبيقات الجوال', type: 'COOP', seats: 2, status: 'CLOSED',
    description: 'تطوير تطبيقات الجوال بتقنية Flutter وربطها بواجهات برمجة التطبيقات.',
    startDate: addDays(TODAY, -235), endDate: addDays(TODAY, -133), deadline: addDays(TODAY, -250),
    location: 'نجران - المقر الرئيسي للشركة', target: TARGET,
    requirements: 'أساسيات البرمجة الكائنية. معرفة Dart أو Flutter ميزة إضافية.',
  },
  // the current trainee's opportunity (applications closed)
  qa: {
    org: 'ruaa', title: 'تدريب تعاوني في ضمان جودة البرمجيات', type: 'COOP', seats: 2, status: 'CLOSED',
    description: 'اختبار التطبيقات يدوياً وآلياً، وكتابة خطط وحالات الاختبار، وتوثيق الأخطاء ومتابعة إصلاحها مع فريق التطوير.',
    startDate: TRAINING_START, endDate: addDays(TRAINING_START, 102), deadline: addDays(TRAINING_START, -14),
    location: 'نجران - المقر الرئيسي للشركة', target: TARGET,
    requirements: 'أساسيات البرمجة وهندسة البرمجيات، والدقة والاهتمام بالتفاصيل.',
  },
  // open — the student applies to this one during the presentation
  web: {
    org: 'ruaa', title: 'تدريب تعاوني في تطوير تطبيقات الويب', type: 'COOP', seats: 3, status: 'OPEN',
    description: 'يشارك المتدرب فريق التطوير في بناء واجهات وتطبيقات ويب لعملاء الشركة، من تحليل المتطلبات إلى الاختبار والنشر، تحت إشراف مهندسي الشركة.',
    startDate: nextStart, endDate: addDays(nextStart, 102), deadline: addDays(TODAY, 30),
    location: 'نجران - المقر الرئيسي للشركة', target: TARGET,
    requirements: 'معرفة بأساسيات HTML و CSS و JavaScript، والقدرة على العمل ضمن فريق. معرفة React أو قواعد البيانات ميزة إضافية.',
  },
  cloud: {
    org: 'sahaba', title: 'تدريب تعاوني في الشبكات والحوسبة السحابية', type: 'COOP', seats: 2, status: 'OPEN',
    description: 'التدريب على إدارة الخوادم والشبكات وخدمات الحوسبة السحابية ومراقبة الأنظمة ضمن فريق البنية التحتية.',
    startDate: nextStart, endDate: addDays(nextStart, 102), deadline: addDays(TODAY, 25),
    location: 'نجران - مركز البيانات', target: TARGET,
    requirements: 'أساسيات الشبكات ونظام Linux. شهادة CCNA أو ما يعادلها ميزة إضافية.',
  },
  data: {
    org: 'wahat', title: 'تدريب تعاوني في تحليل البيانات وذكاء الأعمال', type: 'COOP', seats: 2, status: 'OPEN',
    description: 'تنظيف البيانات وتحليلها وبناء لوحات المؤشرات لدعم قرارات العملاء، باستخدام SQL و Power BI.',
    startDate: nextStart, endDate: addDays(nextStart, 102), deadline: addDays(TODAY, 20),
    location: 'الرياض - حضوري مع إمكانية العمل عن بعد جزئياً', target: TARGET,
    requirements: 'معرفة بلغة SQL وبرنامج Excel. معرفة Python أو Power BI ميزة إضافية.',
  },
};

const WEEKLY_REPORTS = [
  {
    title: 'تقرير الأسبوع الأول',
    content: 'تعرفت على فريق ضمان الجودة وبيئة العمل وأدوات الشركة (Jira و Git)، وحضرت ورشة تعريفية بمنهجية Agile، ودرست متطلبات وحدة تسجيل الدخول وأعددت خطة اختبار مبدئية لها.',
  },
  {
    title: 'تقرير الأسبوع الثاني',
    content: 'نفذت 24 حالة اختبار يدوية على وحدة تسجيل الدخول واكتشفت 5 أخطاء وثّقتها في Jira، وبدأت كتابة اختبارات آلية باستخدام Selenium بإشراف مهندس الجودة، وشاركت في اجتماع مراجعة الإصدار.',
  },
  {
    title: 'تقرير الأسبوع الثالث',
    content: 'أكملت الاختبارات الآلية لوحدة تسجيل الدخول وربطتها بخط التكامل المستمر، وبدأت اختبار وحدة إدارة المستخدمين، وتابعت إصلاح الأخطاء الموثقة مع فريق التطوير.',
  },
];

async function wipe() {
  const tables = await prisma.$queryRaw`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  const list = tables.map((t) => `"public"."${t.tablename}"`).join(', ');
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
}

async function create() {
  const passwordHash = await bcrypt.hash(PASSWORD, 10);
  const userData = (a, role, extra = {}) => ({ name: a.name, email: a.email, phone: a.phone, passwordHash, role, ...extra });

  await prisma.user.create({ data: userData(ADMIN, 'ADMIN') });

  const sup = {};
  for (const [key, s] of Object.entries(SUPERVISORS)) {
    const u = await prisma.user.create({
      data: userData(s, 'ACADEMIC_SUPERVISOR', { academicSupervisor: { create: { department: DEPARTMENT } } }),
      include: { academicSupervisor: true },
    });
    sup[key] = { userId: u.id, id: u.academicSupervisor.id, name: u.name };
  }

  const stu = {};
  for (const [key, s] of Object.entries(STUDENTS)) {
    const u = await prisma.user.create({
      data: userData({ ...s, email: `${s.universityId}@nu.edu.sa` }, 'STUDENT', {
        student: {
          create: {
            universityId: s.universityId, major: 'علوم الحاسب', gpa: s.gpa,
            academicSupervisorId: s.supervisor ? sup[s.supervisor].id : null,
          },
        },
      }),
      include: { student: true },
    });
    stu[key] = { userId: u.id, id: u.student.id, name: u.name };
  }

  const org = {};
  for (const [key, o] of Object.entries(ORGANIZATIONS)) {
    const created = await prisma.organization.create({ data: o.org });
    const u = await prisma.user.create({
      data: userData(o.supervisor, 'ORG_SUPERVISOR', {
        orgSupervisor: { create: { organizationId: created.id, position: o.supervisor.position } },
      }),
      include: { orgSupervisor: true },
    });
    org[key] = { id: created.id, name: created.name, supervisorId: u.orgSupervisor.id, userId: u.id, userName: u.name };
  }

  const opp = {};
  for (const [key, { org: orgKey, ...o }] of Object.entries(OPPORTUNITIES)) {
    opp[key] = await prisma.trainingOpportunity.create({ data: { ...o, ...SITES[orgKey], organizationId: org[orgKey].id } });
  }

  // ── شهد: completed last semester ──
  await prisma.application.create({ data: { studentId: stu.shahad.id, opportunityId: opp.mobile.id, status: 'APPROVED', createdAt: addDays(opp.mobile.startDate, -40) } });
  const done = await prisma.trainingAssignment.create({
    data: {
      studentId: stu.shahad.id, opportunityId: opp.mobile.id, academicSupervisorId: sup.muna.id,
      orgSupervisorId: org.ruaa.supervisorId, startDate: opp.mobile.startDate, endDate: opp.mobile.endDate,
      status: 'COMPLETED', semester: 'الثاني', academicYear: '1447', commencementDate: opp.mobile.startDate,
      employedAfterTraining: true, employerName: org.ruaa.name, employmentRecordedAt: addDays(opp.mobile.endDate, 40),
    },
  });
  // her attendance during last semester (every working day, one excused absence)
  let n = 0;
  for (let d = opp.mobile.startDate; d <= opp.mobile.endDate; d = addDays(d, 1)) {
    if (!isWorkDay(d)) continue;
    n += 1;
    await prisma.attendance.create({
      data: n === 23
        ? { assignmentId: done.id, date: d, status: 'EXCUSED' }
        : {
          assignmentId: done.id, date: d, status: 'PRESENT',
          checkIn: at(d, 7, [50, 55, 58, 53, 57][n % 5]), checkOut: at(d, 15, [3, 6, 1, 9, 4][n % 5]),
          checkInDistance: [14, 28, 9, 37, 22, 45][n % 6], checkOutDistance: [19, 33, 11, 26, 40][n % 5],
        },
    });
  }
  await prisma.report.create({
    data: {
      assignmentId: done.id, type: 'FINAL', title: 'التقرير النهائي للتدريب التعاوني', status: 'APPROVED',
      submittedById: stu.shahad.userId, createdAt: addDays(opp.mobile.endDate, -3),
      content: 'شاركت خلال فترة التدريب في تطوير تطبيق الجوال الخاص بخدمة العملاء بتقنية Flutter، وتعلمت ربط التطبيق بواجهات برمجة التطبيقات واختباره ونشره على متاجر التطبيقات.',
    },
  });
  const scores = [5, 5, 4, 5, 5, 5, 4, 5];
  await prisma.evaluation.create({
    data: {
      assignmentId: done.id, evaluatorId: org.ruaa.userId, evaluatorTitle: ORGANIZATIONS.ruaa.supervisor.position,
      scores: Object.fromEntries(CRITERIA.map((c, i) => [c.key, { score: scores[i], notes: '' }])),
      totalScore: scores.reduce((a, b) => a + b, 0), wouldHire: true, satisfaction: 4,
      comments: 'متدربة متميزة، سريعة التعلم وملتزمة بمواعيد التسليم، وأضافت قيمة واضحة لفريق تطوير تطبيقات الجوال.',
      createdAt: addDays(opp.mobile.endDate, -2),
    },
  });
  await prisma.finalGrade.create({
    data: { assignmentId: done.id, grade: 94, finalizedById: sup.muna.userId, finalizedAt: addDays(opp.mobile.endDate, 5) },
  });

  // ── ريان: in training for about two weeks ──
  await prisma.application.create({ data: { studentId: stu.rayan.id, opportunityId: opp.qa.id, status: 'APPROVED', createdAt: addDays(TRAINING_START, -25) } });
  const active = await prisma.trainingAssignment.create({
    data: {
      studentId: stu.rayan.id, opportunityId: opp.qa.id, academicSupervisorId: sup.muna.id,
      orgSupervisorId: org.ruaa.supervisorId, startDate: opp.qa.startDate, endDate: opp.qa.endDate,
      status: 'ACTIVE', semester: 'الأول', academicYear: '1448', commencementDate: TRAINING_START,
    },
  });

  // attendance on every working day until yesterday (today is left empty to check in live)
  let i = 0;
  for (let d = TRAINING_START; d < TODAY; d = addDays(d, 1)) {
    if (!isWorkDay(d)) continue;
    i += 1;
    if (i === 7) {
      await prisma.attendance.create({ data: { assignmentId: active.id, date: d, status: 'EXCUSED' } });
      continue;
    }
    const late = i === 4;
    const inMin = late ? 38 : [52, 57, 55, 59, 54, 58][i % 6];
    await prisma.attendance.create({
      data: {
        assignmentId: active.id, date: d, status: late ? 'LATE' : 'PRESENT',
        checkIn: at(d, late ? 8 : 7, inMin), checkOut: at(d, 15, [2, 5, 1, 8, 4][i % 5]),
        checkInDistance: [23, 41, 12, 67, 35, 18, 52][i % 7], checkOutDistance: [30, 15, 48, 9, 61, 27][i % 6],
      },
    });
  }

  // a weekly report for every finished week: the last one waits for review
  const weeks = Math.min(WEEKLY_REPORTS.length, Math.floor((TODAY - TRAINING_START) / (7 * 864e5)));
  let lastReport = null;
  for (let w = 1; w <= weeks; w += 1) {
    const r = WEEKLY_REPORTS[w - 1];
    lastReport = await prisma.report.create({
      data: {
        assignmentId: active.id, type: 'WEEKLY', weekNumber: w, title: r.title, content: r.content,
        status: w < weeks ? 'APPROVED' : 'SUBMITTED', submittedById: stu.rayan.userId,
        createdAt: at(addDays(TRAINING_START, 7 * w - 3), 14, 20),
      },
    });
  }

  const tasks = [
    {
      title: 'إعداد خطة اختبار لوحدة تسجيل الدخول', status: 'DONE', due: 4, done: 4,
      description: 'خطة تغطي الحالات الناجحة والفاشلة وحدود المدخلات ورسائل الخطأ.',
      studentNote: 'تم إعداد الخطة وتغطية 24 حالة اختبار، ورُفعت في مجلد الفريق.',
    },
    {
      title: 'كتابة اختبارات آلية لوحدة تسجيل الدخول باستخدام Selenium', status: 'IN_PROGRESS', due: 16,
      description: 'أتمتة حالات الاختبار الأساسية وربطها بخط التكامل المستمر.',
      studentNote: 'أنجزت 10 حالات من أصل 24.',
    },
    {
      title: 'توثيق الأخطاء المكتشفة في نظام تتبع المشكلات', status: 'TODO', due: 18,
      description: 'توثيق كل خطأ بخطوات إعادة الإنتاج ولقطات الشاشة ودرجة الخطورة.',
    },
  ];
  for (const t of tasks) {
    await prisma.task.create({
      data: {
        assignmentId: active.id, title: t.title, description: t.description, status: t.status,
        dueDate: addDays(TRAINING_START, t.due), studentNote: t.studentNote || null,
        completedAt: t.done ? at(addDays(TRAINING_START, t.done), 13, 40) : null,
        createdById: org.ruaa.userId, createdAt: at(addDays(TRAINING_START, 1), 9, 15),
      },
    });
  }

  for (const a of [
    { day: 0, title: 'حضور ورشة تعريفية بمنهجية Agile', description: 'ورشة قدمها مدير المشاريع عن إدارة المهام بأسلوب Scrum والاجتماعات اليومية.' },
    { day: 9, title: 'المشاركة في اجتماع مراجعة الإصدار', description: 'عرضت نتائج اختبار وحدة تسجيل الدخول والأخطاء المكتشفة أمام فريق التطوير.' },
  ]) {
    await prisma.activity.create({
      data: {
        assignmentId: active.id, title: a.title, description: a.description,
        date: addDays(TRAINING_START, a.day), submittedById: stu.rayan.userId,
      },
    });
  }

  await prisma.supervisorNote.create({
    data: {
      assignmentId: active.id, supervisorId: sup.muna.userId, createdAt: at(addDays(TRAINING_START, 8), 11, 0),
      note: 'بداية موفقة وتقارير واضحة. أرجو الاهتمام بالحضور في الموعد، وتوثيق ما تتعلمه من أدوات الاختبار الآلي في التقرير القادم.',
    },
  });

  // a field-visit request waiting for the company's answer
  const visitDay = nextWorkDay(addDays(TODAY, 3));
  await prisma.fieldVisit.create({
    data: {
      academicSupervisorId: sup.muna.id, orgSupervisorId: org.ruaa.supervisorId, scheduledAt: at(visitDay, 10, 0),
      requestMessage: 'أرغب بزيارة المتدرب ريان آل عباس للاطلاع على سير تدريبه ومناقشة خطة المهام القادمة.',
    },
  });

  // notifications that match the data above
  const when = new Intl.DateTimeFormat('ar-SA-u-ca-gregory', { dateStyle: 'medium', timeZone: 'Asia/Riyadh' }).format(visitDay);
  const notes = [
    [org.ruaa.userId, `طلب زيارة ميدانية من ${sup.muna.name} بتاريخ ${when} 10:00. الرجاء الرد بالموافقة أو الاعتذار.`],
    [org.ruaa.userId, `أنجز ${stu.rayan.name} المهمة: ${tasks[0].title}`],
  ];
  if (lastReport) {
    notes.push([sup.muna.userId, `أرسل ${stu.rayan.name} تقريراً أسبوعياً: ${lastReport.title}`]);
    notes.push([org.ruaa.userId, `أرسل ${stu.rayan.name} تقريراً أسبوعياً: ${lastReport.title}`]);
  }
  for (const [userId, message] of notes) await prisma.notification.create({ data: { userId, message } });
}

async function main() {
  if (!process.argv.includes('--confirm')) {
    console.log('This DELETES all data in the database and creates the presentation accounts.');
    console.log('Run again with --confirm:  npm run db:presentation -- --confirm');
    return;
  }
  await wipe();
  await create();
  console.log(`Presentation data created (dates from ${TODAY.toISOString().slice(0, 10)}). Password for every account: ${PASSWORD}`);
  console.log(`  admin                 ${ADMIN.email}`);
  console.log(`  supervisor (empty)    ${SUPERVISORS.fahd.email}`);
  console.log(`  supervisor (trainees) ${SUPERVISORS.muna.email}`);
  console.log(`  new student           ${STUDENTS.abdulrahman.universityId}@nu.edu.sa`);
  console.log(`  trainee               ${STUDENTS.rayan.universityId}@nu.edu.sa`);
  console.log(`  training provider     ${ORGANIZATIONS.ruaa.supervisor.email}`);
}

main()
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
