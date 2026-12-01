/**
 * Test of training tasks and documented activities against a RUNNING server:
 * temporary assignment -> provider / academic supervisor give tasks -> student updates progress -> author notified
 * -> permissions -> student documents activities with a photo -> supervisors see them and can open the photo.
 *
 * Usage:  1) npm run dev   (database running and seeded)
 *         2) npm run test:tasks
 * It creates temporary data and deletes it at the end.
 */
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { PrismaClient } = require('@prisma/client');
const { UPLOAD_DIR } = require('../src/config/uploads');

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

async function api(method, p, { token, body, form } = {}) {
  const res = await fetch(BASE + p, {
    method,
    headers: { ...(!form && { 'Content-Type': 'application/json' }), ...(token && { Authorization: `Bearer ${token}` }) },
    body: form || (body ? JSON.stringify(body) : undefined),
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
const TINY_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

async function upload(token, buffer, name, type) {
  const form = new FormData();
  form.append('file', new Blob([buffer], { type }), name);
  return api('POST', '/attachments', { token, form });
}

async function main() {
  console.log(`Tasks / activities test against ${BASE}\n`);
  if ((await api('GET', '/health')).status !== 200) throw new Error('Server is not running. Start it with: npm run dev');

  const t = {
    admin: await login('admin@coop.test'),
    student: await login('student@coop.test'),
    academic: await login('academic@coop.test'),
    company: await login('company@coop.test'),
  };
  let opportunityId = null;
  const attachmentIds = [];

  try {
    console.log('Setup: temporary assignment for student@coop.test');
    let r = await api('POST', '/opportunities', {
      token: t.company,
      body: { title: 'Tasks test opportunity', description: 'Temporary', seats: 1, startDate: ymd(addDays(-7)), endDate: ymd(addDays(60)) },
    });
    opportunityId = r.data?.id;
    r = await api('POST', '/applications', { token: t.student, body: { opportunityId } });
    const applicationId = r.data?.id;
    await api('PATCH', `/applications/${applicationId}/status`, { token: t.academic, body: { status: 'NOMINATED' } });
    await api('PATCH', `/applications/${applicationId}/status`, { token: t.company, body: { status: 'APPROVED' } });
    const academic = await prisma.academicSupervisor.findFirst({ where: { user: { email: 'academic@coop.test' } } });
    const orgSup = await prisma.orgSupervisor.findFirst({ where: { user: { email: 'company@coop.test' } } });
    r = await api('POST', '/assignments', {
      token: t.admin,
      body: { applicationId, academicSupervisorId: academic.id, orgSupervisorId: orgSup.id },
    });
    check('assignment created (201)', r.status === 201, show(r));
    const assignmentId = r.data?.id;

    console.log('Tasks');
    r = await api('POST', '/tasks', { token: t.student, body: { assignmentId, title: 'x' } });
    check('student cannot create a task (403)', r.status === 403, show(r));

    r = await api('POST', '/tasks', {
      token: t.company,
      body: { assignmentId, title: 'Tasks test: build the login page', description: 'React + API', dueDate: ymd(addDays(3)) },
    });
    check('provider creates a task (201, TODO)', r.status === 201 && r.data.status === 'TODO' && r.data.createdBy?.name, show(r));
    const taskId = r.data?.id;

    r = await api('POST', '/tasks', { token: t.academic, body: { assignmentId, title: 'Tasks test: read the policy' } });
    check('academic supervisor creates a task (201)', r.status === 201, show(r));
    const academicTaskId = r.data?.id;

    r = await api('POST', '/tasks', { token: t.company, body: { assignmentId, title: 'bad', dueDate: '03/12/2026' } });
    check('invalid due date is rejected (400)', r.status === 400, show(r));

    r = await api('GET', '/notifications?unread=true&limit=100', { token: t.student });
    check('student is notified of the new task', r.data.items.some((n) => n.message.includes('Tasks test: build the login page')), show(r));

    r = await api('GET', `/tasks?assignmentId=${assignmentId}`, { token: t.student });
    check('student lists the tasks (2)', r.status === 200 && r.data.items.length === 2, show(r));
    r = await api('GET', `/tasks?assignmentId=${assignmentId}`, { token: t.academic });
    check('academic supervisor lists the tasks (2)', r.status === 200 && r.data.items.length === 2, show(r));

    r = await api('PATCH', `/tasks/${taskId}/status`, { token: t.student, body: { status: 'IN_PROGRESS' } });
    check('student starts the task (IN_PROGRESS)', r.status === 200 && r.data.status === 'IN_PROGRESS' && !r.data.completedAt, show(r));

    r = await api('PATCH', `/tasks/${taskId}/status`, { token: t.company, body: { status: 'DONE' } });
    check('provider cannot change the progress (403)', r.status === 403, show(r));

    r = await api('PATCH', `/tasks/${taskId}/status`, { token: t.student, body: { status: 'DONE', studentNote: 'Finished, link in the report' } });
    check('student completes the task with a note', r.status === 200 && r.data.status === 'DONE' && r.data.completedAt && r.data.studentNote, show(r));

    r = await api('GET', '/notifications?unread=true&limit=100', { token: t.company });
    check('provider is notified that the task is done', r.data.items.some((n) => n.message.includes('أنجز') && n.message.includes('Tasks test: build the login page')), show(r));

    r = await api('PATCH', `/tasks/${taskId}`, { token: t.academic, body: { title: 'changed' } });
    check('only the author edits a task (403)', r.status === 403, show(r));
    r = await api('PATCH', `/tasks/${taskId}`, { token: t.company, body: { dueDate: null, description: 'React' } });
    check('author edits the task', r.status === 200 && r.data.dueDate === null && r.data.description === 'React', show(r));

    r = await api('DELETE', `/tasks/${academicTaskId}`, { token: t.company });
    check('only the author deletes a task (403)', r.status === 403, show(r));
    r = await api('DELETE', `/tasks/${academicTaskId}`, { token: t.academic });
    check('author deletes the task (204)', r.status === 204, show(r));

    console.log('Activities');
    r = await upload(t.student, TINY_PNG, 'نشاط.png', 'image/png');
    check('student uploads a photo', r.status === 201, show(r));
    const imageId = r.data?.id;
    attachmentIds.push(imageId);
    r = await upload(t.student, Buffer.from('hello'), 'notes.txt', 'text/plain');
    const textId = r.data?.id;
    attachmentIds.push(textId);

    r = await api('POST', '/activities', { token: t.student, body: { assignmentId, title: 'x', imageId: textId } });
    check('a non-image file is rejected as the photo (400)', r.status === 400, show(r));
    r = await api('POST', '/activities', { token: t.student, body: { assignmentId, title: 'x', date: ymd(addDays(2)) } });
    check('a future date is rejected (400)', r.status === 400, show(r));
    r = await api('POST', '/activities', { token: t.company, body: { assignmentId, title: 'x' } });
    check('provider cannot add an activity (403)', r.status === 403, show(r));

    r = await api('POST', '/activities', {
      token: t.student,
      body: { assignmentId, title: 'Tasks test: server setup', description: 'Configured the network', date: ymd(addDays(-1)), imageId },
    });
    check('student documents an activity with a photo (201)', r.status === 201 && r.data.image?.id === imageId, show(r));
    const activityId = r.data?.id;

    r = await api('POST', '/activities', { token: t.student, body: { assignmentId, title: 'Tasks test: no photo' } });
    check('activity without a photo, dated today (201)', r.status === 201 && r.data.image === null, show(r));

    r = await api('GET', `/activities?assignmentId=${assignmentId}`, { token: t.company });
    check('provider sees the activities (2)', r.status === 200 && r.data.items.length === 2, show(r));
    r = await api('GET', `/activities?assignmentId=${assignmentId}`, { token: t.academic });
    check('academic supervisor sees the activities (2)', r.status === 200 && r.data.items.length === 2, show(r));

    let res = await fetch(`${BASE}/attachments/${imageId}`, { headers: { Authorization: `Bearer ${t.academic}` } });
    check('academic supervisor can open the activity photo', res.status === 200);
    res = await fetch(`${BASE}/attachments/${imageId}`, { headers: { Authorization: `Bearer ${t.company}` } });
    check('provider can open the activity photo', res.status === 200);

    r = await api('DELETE', `/activities/${activityId}`, { token: t.company });
    check('provider cannot delete an activity (403)', r.status === 403, show(r));
    r = await api('DELETE', `/activities/${activityId}`, { token: t.student });
    check('student deletes their activity (204)', r.status === 204, show(r));

    console.log('Closed training');
    await api('PATCH', `/assignments/${assignmentId}/status`, { token: t.admin, body: { status: 'COMPLETED' } });
    r = await api('POST', '/tasks', { token: t.company, body: { assignmentId, title: 'late task' } });
    check('no new tasks after the training ends (400)', r.status === 400, show(r));
  } finally {
    // deleting the assignment cascades to its tasks and activities
    if (opportunityId) {
      await prisma.trainingAssignment.deleteMany({ where: { opportunityId } });
      await prisma.trainingOpportunity.delete({ where: { id: opportunityId } }).catch(() => {});
    }
    const atts = await prisma.attachment.findMany({ where: { id: { in: attachmentIds.filter(Boolean) } } });
    for (const a of atts) fs.rmSync(path.join(UPLOAD_DIR, a.storedName), { force: true });
    await prisma.attachment.deleteMany({ where: { id: { in: atts.map((a) => a.id) } } });
    await prisma.$disconnect();
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
