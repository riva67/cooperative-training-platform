/**
 * Full-flow test of the training lifecycle against a RUNNING server:
 * opportunity -> apply -> nominate -> approve -> assignment -> attendance -> report -> note
 * -> final grade -> notifications -> statistics -> letter.
 *
 * Usage:  1) npm run dev   (database running and seeded)
 *         2) npm run test:flow
 * It creates temporary data and deletes it at the end.
 */
require('dotenv').config();
const bcrypt = require('bcryptjs');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();
const BASE = process.env.API_URL || `http://localhost:${process.env.PORT || 4000}`;
const PASSWORD = 'Password123!';

let passed = 0;
let failed = 0;
function check(name, condition, extra = '') {
  if (condition) { passed++; console.log(`  ✔ ${name}`); }
  else { failed++; console.log(`  ✘ ${name} ${extra}`); }
}
const show = (r) => `(got ${r.status}: ${JSON.stringify(r.data)?.slice(0, 200)})`;

async function api(method, p, { token, body } = {}) {
  const res = await fetch(BASE + p, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch { /* empty body */ }
  return { status: res.status, data };
}
async function login(email) {
  const r = await api('POST', '/auth/login', { body: { email, password: PASSWORD } });
  if (r.status !== 200) throw new Error(`Login failed for ${email}: ${r.status}`);
  return r.data.token;
}
const ymd = (d) => d.toISOString().split('T')[0];
const addDays = (n) => new Date(Date.now() + n * 864e5);

async function main() {
  console.log(`Flow test against ${BASE}\n`);
  const health = await api('GET', '/health');
  if (health.status !== 200) throw new Error('Server is not running. Start it with: npm run dev');

  // a temporary student (with no supervisor and no placement), deleted at the end
  const tempEmail = `flow-student-${Date.now()}@coop.test`;
  const tempUser = await prisma.user.create({
    data: {
      name: 'Flow Test Student', email: tempEmail, passwordHash: await bcrypt.hash(PASSWORD, 10), role: 'STUDENT',
      student: { create: { universityId: `FT${Date.now()}`, gpa: 4.5 } },
    },
  });
  const t = {
    admin: await login('admin@coop.test'),
    student: await login(tempEmail),
    academic: await login('academic@coop.test'),
    company: await login('company@coop.test'),
  };
  let opportunityId = null;
  let otherOpportunityId = null;
  let seatOpportunityId = null;
  let secondOpportunityId = null;
  const tempUserIds = [];
  const academic = await prisma.academicSupervisor.findFirst({ where: { user: { email: 'academic@coop.test' } } });
  const studentProfile = await prisma.student.findFirst({ where: { userId: tempUser.id } });

  try {
    console.log('Opportunities');
    let r = await api('POST', '/opportunities', {
      token: t.student,
      body: { title: 'Flow test', description: 'x', seats: 1, startDate: ymd(addDays(-1)), endDate: ymd(addDays(30)) },
    });
    check('student cannot create an opportunity (403)', r.status === 403, show(r));

    r = await api('POST', '/opportunities', {
      token: t.company,
      body: { title: 'Flow test opportunity', description: 'Temporary', seats: 1, startDate: ymd(addDays(-1)), endDate: ymd(addDays(30)) },
    });
    check('company creates an opportunity (201)', r.status === 201, show(r));
    opportunityId = r.data?.id;

    r = await api('GET', '/opportunities?search=Flow%20test', { token: t.student });
    check('student can search opportunities', r.status === 200 && r.data.items.some((o) => o.id === opportunityId), show(r));

    r = await api('POST', '/opportunities', {
      token: t.company,
      body: { title: 'Flow test second opportunity', description: 'Temporary', seats: 1, startDate: ymd(addDays(-1)), endDate: ymd(addDays(30)) },
    });
    otherOpportunityId = r.data?.id;

    console.log('Student assigned to an academic supervisor by the admin');
    r = await api('PATCH', `/users/students/${studentProfile.id}/supervisor`, { token: t.admin, body: { academicSupervisorId: null } });
    check('admin removes the student\'s supervisor (200)', r.status === 200 && r.data.academicSupervisorId === null, show(r));
    r = await api('GET', '/supervisor/my-students', { token: t.academic });
    check('supervisor does not see an unassigned student', r.status === 200 && !r.data.items.some((x) => x.id === studentProfile.id), show(r));

    console.log('Applications');
    r = await api('POST', '/applications', { token: t.student, body: { opportunityId } });
    check('student applies (201, PENDING)', r.status === 201 && r.data.status === 'PENDING', show(r));
    const applicationId = r.data?.id;

    r = await api('GET', '/notifications?unread=true&limit=100', { token: t.admin });
    check('admin is told the applicant has no supervisor', r.status === 200 && r.data.items.some((n) => n.message.includes('Flow test opportunity') && n.message.includes('مشرف')), show(r));
    r = await api('GET', '/applications?limit=100', { token: t.academic });
    check('supervisor does not see applications of unassigned students', r.status === 200 && !r.data.items.some((a) => a.id === applicationId), show(r));
    r = await api('PATCH', `/applications/${applicationId}/status`, { token: t.academic, body: { status: 'NOMINATED' } });
    check('supervisor cannot nominate a student not assigned to them (403)', r.status === 403, show(r));

    r = await api('PATCH', `/users/students/${studentProfile.id}/supervisor`, { token: t.student, body: { academicSupervisorId: academic.id } });
    check('student cannot assign a supervisor (403)', r.status === 403, show(r));
    r = await api('PATCH', `/users/students/${studentProfile.id}/supervisor`, { token: t.admin, body: { academicSupervisorId: academic.id } });
    check('admin assigns the student to the supervisor (200)', r.status === 200 && r.data.academicSupervisorId === academic.id, show(r));
    r = await api('GET', '/supervisor/my-students', { token: t.academic });
    check('supervisor now sees the student and the application', r.status === 200
      && r.data.items.some((x) => x.id === studentProfile.id && x.applications.some((a) => a.id === applicationId)), show(r));

    r = await api('POST', '/applications', { token: t.student, body: { opportunityId: otherOpportunityId } });
    const otherApplicationId = r.data?.id;
    r = await api('GET', '/notifications?unread=true&limit=100', { token: t.academic });
    check('the assigned supervisor is notified of a new application', r.status === 200 && r.data.items.some((n) => n.message.includes('Flow test second opportunity')), show(r));

    r = await api('POST', '/applications', { token: t.student, body: { opportunityId } });
    check('applying twice is rejected (409)', r.status === 409, show(r));

    r = await api('PATCH', `/applications/${applicationId}/status`, { token: t.company, body: { status: 'APPROVED' } });
    check('company cannot approve before nomination (400)', r.status === 400, show(r));

    r = await api('PATCH', `/applications/${applicationId}/status`, { token: t.academic, body: { status: 'NOMINATED' } });
    check('academic supervisor nominates (200)', r.status === 200 && r.data.status === 'NOMINATED', show(r));

    r = await api('GET', `/opportunities/${opportunityId}/applicants`, { token: t.company });
    check('company sees applicants', r.status === 200 && r.data.count === 1, show(r));

    r = await api('PATCH', `/applications/${applicationId}/status`, { token: t.company, body: { status: 'APPROVED' } });
    check('company approves (200)', r.status === 200 && r.data.status === 'APPROVED', show(r));
    const other = await prisma.application.findUnique({ where: { id: otherApplicationId } });
    check('the student\'s other open application is closed automatically', other?.status === 'REJECTED', `(got ${other?.status})`);

    console.log('Assignment');
    const orgSup = await prisma.orgSupervisor.findFirst({ where: { user: { email: 'company@coop.test' } } });
    r = await api('POST', '/assignments', {
      token: t.admin,
      body: { applicationId, orgSupervisorId: orgSup.id, semester: 'Test', academicYear: '1448' },
    });
    check('admin creates the assignment; supervisor defaults to the student\'s (201)', r.status === 201 && r.data.academicSupervisorId === academic.id, show(r));
    const assignmentId = r.data?.id;

    r = await api('GET', `/assignments/${assignmentId}/letter`, { token: t.student });
    check('training letter is generated', r.status === 200 && r.data.studentName && r.data.companyName, show(r));

    console.log('Attendance (geofence: within the training site only)');
    const SITE = { latitude: 17.5656, longitude: 44.2289 };
    r = await api('PATCH', `/opportunities/${opportunityId}`, { token: t.company, body: { latitude: SITE.latitude } });
    check('latitude without longitude is refused (400)', r.status === 400, show(r));
    r = await api('PATCH', `/opportunities/${opportunityId}`, { token: t.company, body: { ...SITE, radiusMeters: 200 } });
    check('company sets the training site on the map', r.status === 200 && r.data.latitude === SITE.latitude && r.data.radiusMeters === 200, show(r));

    r = await api('POST', '/attendance/check-in', { token: t.student, body: { assignmentId } });
    check('check-in without a location is refused (400)', r.status === 400 && r.data.code === 'LOCATION_REQUIRED', show(r));
    r = await api('POST', '/attendance/check-in', { token: t.student, body: { assignmentId, latitude: 17.5856, longitude: 44.2289, accuracy: 20 } });
    check('check-in ~2.2 km away is refused (403) with the distance', r.status === 403 && r.data.code === 'OUT_OF_RANGE' && r.data.distance > 2000, show(r));

    r = await api('POST', '/attendance/check-in', { token: t.student, body: { assignmentId, latitude: 17.5660, longitude: 44.2290, accuracy: 15 } });
    check('student checks in at the site (201) and the distance is saved', r.status === 201 && r.data.checkInDistance < 100, show(r));
    const attendanceId = r.data?.id;
    const near = { latitude: 17.5658, longitude: 44.2288, accuracy: 10 };

    r = await api('POST', '/attendance/check-in', { token: t.student, body: { assignmentId, ...near } });
    check('second check-in is rejected (409)', r.status === 409, show(r));

    r = await api('POST', '/attendance/check-out', { token: t.student, body: { assignmentId, ...near } });
    check('student checks out (200, early-leave warning)', r.status === 200 && r.data.checkOut && r.data.warning, show(r));

    r = await api('PATCH', `/attendance/${attendanceId}`, { token: t.company, body: { status: 'LATE' } });
    check('company marks the day LATE', r.status === 200 && r.data.status === 'LATE', show(r));

    r = await api('GET', `/assignments/${assignmentId}/attendance`, { token: t.student });
    check('attendance list + summary', r.status === 200 && r.data.summary.late === 1, show(r));

    console.log('Reports, notes, grade');
    r = await api('POST', '/reports', { token: t.student, body: { assignmentId, type: 'WEEKLY', title: 'Week 1', content: 'Did things' } });
    check('student submits a weekly report (201)', r.status === 201 && r.data.status === 'SUBMITTED', show(r));
    const reportId = r.data?.id;

    r = await api('POST', '/reports', { token: t.student, body: { assignmentId, type: 'APPROVAL', title: 'x', content: 'x' } });
    check('student cannot submit an APPROVAL report (403)', r.status === 403, show(r));

    r = await api('PATCH', `/reports/${reportId}/status`, { token: t.academic, body: { status: 'APPROVED' } });
    check('academic supervisor approves the report', r.status === 200 && r.data.status === 'APPROVED', show(r));

    r = await api('POST', '/notes', { token: t.academic, body: { assignmentId, note: 'Good progress' } });
    check('academic supervisor adds a note (201)', r.status === 201, show(r));
    r = await api('GET', `/assignments/${assignmentId}/notes`, { token: t.student });
    check('student can read notes', r.status === 200 && r.data.length === 1, show(r));

    r = await api('GET', '/supervisor/students', { token: t.academic });
    const row = Array.isArray(r.data) && r.data.find((x) => x.assignment.id === assignmentId);
    check('monitoring list shows the trainee', r.status === 200 && row && row.reportsSubmitted === 1, show(r));

    r = await api('POST', '/final-grades', { token: t.company, body: { assignmentId, grade: 90 } });
    check('company cannot set the final grade (403)', r.status === 403, show(r));
    r = await api('POST', '/final-grades', { token: t.academic, body: { assignmentId, grade: 90 } });
    check('academic supervisor sets the final grade (201)', r.status === 201, show(r));
    r = await api('POST', '/final-grades', { token: t.academic, body: { assignmentId, grade: 80 } });
    check('second final grade is rejected (409)', r.status === 409, show(r));
    r = await api('GET', `/final-grades/${assignmentId}`, { token: t.student });
    check('student can read the final grade', r.status === 200 && r.data.grade === 90, show(r));
    r = await api('GET', `/assignments/${assignmentId}`, { token: t.student });
    check('assignment is now COMPLETED', r.status === 200 && r.data.status === 'COMPLETED', show(r));

    console.log('Archive mode (training completed: read only, the account stays)');
    r = await api('POST', '/reports', { token: t.student, body: { assignmentId, type: 'WEEKLY', weekNumber: 2, title: 'Late', content: 'x' } });
    check('no new report after the training ended (400 ARCHIVED)', r.status === 400 && r.data.code === 'ARCHIVED', show(r));
    r = await api('POST', '/activities', { token: t.student, body: { assignmentId, title: 'Late activity' } });
    check('no new activity after the training ended (400 ARCHIVED)', r.status === 400 && r.data.code === 'ARCHIVED', show(r));
    r = await api('POST', '/attendance/check-in', { token: t.student, body: { assignmentId, ...near } });
    check('no attendance after the training ended (400)', r.status === 400, show(r));
    r = await api('PATCH', `/assignments/${assignmentId}/employment`, { token: t.student, body: { employed: true, employerName: 'Flow Co.' } });
    check('the student still records post-training employment (200)', r.status === 200 && r.data.employedAfterTraining === true, show(r));
    r = await api('GET', `/assignments/${assignmentId}/letter`, { token: t.student });
    check('the student still opens the training letter (200)', r.status === 200, show(r));

    console.log('Seats: a cancelled training frees its seat');
    const seatUser = await prisma.user.create({
      data: {
        name: 'Seat Test Student', email: `flow-seat-${Date.now()}@coop.test`, passwordHash: await bcrypt.hash(PASSWORD, 10), role: 'STUDENT',
        student: { create: { universityId: `FS${Date.now()}`, academicSupervisorId: academic.id } },
      },
    });
    tempUserIds.push(seatUser.id);
    t.seat = await login(seatUser.email);
    r = await api('POST', '/opportunities', {
      token: t.company,
      body: { title: 'Flow test seat opportunity', description: 'Temporary', seats: 1, startDate: ymd(addDays(-1)), endDate: ymd(addDays(30)) },
    });
    seatOpportunityId = r.data?.id;
    r = await api('POST', '/opportunities', {
      token: t.company,
      body: { title: 'Flow test second opportunity', description: 'Temporary', seats: 5, startDate: ymd(addDays(-1)), endDate: ymd(addDays(30)) },
    });
    secondOpportunityId = r.data?.id;
    r = await api('POST', '/applications', { token: t.student, body: { opportunityId: secondOpportunityId } });
    check('a student whose training ended cannot apply again (400 ARCHIVED)', r.status === 400 && r.data.code === 'ARCHIVED', show(r));
    r = await api('POST', '/applications', { token: t.seat, body: { opportunityId: seatOpportunityId } });
    const seatApp = r.data?.id;
    await api('PATCH', `/applications/${seatApp}/status`, { token: t.academic, body: { status: 'NOMINATED' } });
    await api('PATCH', `/applications/${seatApp}/status`, { token: t.company, body: { status: 'APPROVED' } });
    r = await api('GET', `/opportunities/${seatOpportunityId}`, { token: t.company });
    check('the only seat taken -> applications closed', r.data.status === 'CLOSED' && r.data.seatsAvailable === 0, show(r));
    r = await api('POST', '/applications', { token: t.seat, body: { opportunityId: secondOpportunityId } });
    check('an accepted student cannot apply to another opportunity (400)', r.status === 400 && r.data.error.startsWith('You have already been accepted'), show(r));
    r = await api('POST', '/assignments', { token: t.admin, body: { applicationId: seatApp, orgSupervisorId: orgSup.id } });
    r = await api('PATCH', `/assignments/${r.data?.id}/status`, { token: t.admin, body: { status: 'CANCELLED' } });
    check('admin cancels the training', r.status === 200 && r.data.status === 'CANCELLED', show(r));
    r = await api('GET', `/opportunities/${seatOpportunityId}`, { token: t.company });
    check('the seat is free again and applications reopen', r.data.status === 'OPEN' && r.data.seatsAvailable === 1, show(r));
    r = await api('GET', '/notifications?unread=true&limit=50', { token: t.company });
    check('the company is told a seat is free', r.data.items.some((n) => n.message.includes('تحرر مقعد')), show(r));
    r = await api('POST', '/applications', { token: t.seat, body: { opportunityId: secondOpportunityId } });
    check('after the training is cancelled the student can apply again (201)', r.status === 201, show(r));

    console.log('Notifications and statistics');
    r = await api('GET', '/notifications?unread=true', { token: t.student });
    check('student has unread notifications', r.status === 200 && r.data.unreadCount > 0, show(r));
    const firstId = r.data?.items?.[0]?.id;
    r = await api('PATCH', `/notifications/${firstId}/read`, { token: t.student });
    check('mark one as read', r.status === 200 && r.data.isRead === true, show(r));
    r = await api('PATCH', `/notifications/${firstId}/read`, { token: t.company });
    check("cannot mark someone else's notification (404)", r.status === 404, show(r));
    r = await api('PATCH', '/notifications/read-all', { token: t.student });
    check('mark all as read', r.status === 200 && typeof r.data.updated === 'number', show(r));

    r = await api('GET', '/stats/summary', { token: t.academic });
    check('stats summary (academic)', r.status === 200 && r.data.totalOpportunities >= 1 && r.data.completedAssignments >= 1, show(r));
    r = await api('GET', '/stats/summary', { token: t.student });
    check('stats are not available to students (403)', r.status === 403, show(r));
  } finally {
    // cleanup: deleting the opportunity cascades to applications; assignments are removed first
    for (const id of [opportunityId, otherOpportunityId, seatOpportunityId, secondOpportunityId].filter(Boolean)) {
      await prisma.trainingAssignment.deleteMany({ where: { opportunityId: id } });
      await prisma.trainingOpportunity.delete({ where: { id } }).catch(() => {});
    }
    await prisma.trainingAssignment.deleteMany({ where: { studentId: studentProfile.id } });
    await prisma.user.delete({ where: { id: tempUser.id } }).catch((e) => console.error('cleanup:', e.message));
    await prisma.user.deleteMany({ where: { id: { in: tempUserIds } } }).catch((e) => console.error('cleanup:', e.message));
    await prisma.$disconnect();
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });