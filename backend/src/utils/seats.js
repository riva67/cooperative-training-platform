// Training seats of an opportunity.
//  - A seat is taken by every APPROVED application, except when that student's training at the
//    opportunity was cancelled (the seat is free again).
//  - When the last seat is taken, applications close automatically (status CLOSED, autoClosed = true)
//    and the applications still waiting (PENDING / NOMINATED) are closed, with a notification.
//  - When a seat frees up (more seats, or a cancelled training), an auto-closed opportunity reopens
//    if its application deadline has not passed.
const prisma = require('../config/prisma');
const { notify } = require('./notify');
const { logAction } = require('./audit');
const { todayDate, dateOnly } = require('./dates');

/** Map opportunityId -> number of seats taken. */
async function seatsTakenMap(opportunityIds) {
  const ids = [...new Set(opportunityIds)];
  if (!ids.length) return {};
  const [approved, assignments] = await Promise.all([
    prisma.application.findMany({
      where: { opportunityId: { in: ids }, status: 'APPROVED' },
      select: { opportunityId: true, studentId: true },
    }),
    prisma.trainingAssignment.findMany({
      where: { opportunityId: { in: ids } },
      select: { opportunityId: true, studentId: true, status: true },
    }),
  ]);
  // student + opportunity whose every training there was cancelled -> the seat is free
  const byKey = new Map();
  for (const a of assignments) {
    const key = `${a.opportunityId}-${a.studentId}`;
    const v = byKey.get(key) || { cancelled: false, other: false };
    if (a.status === 'CANCELLED') v.cancelled = true; else v.other = true;
    byKey.set(key, v);
  }
  const taken = Object.fromEntries(ids.map((id) => [id, 0]));
  for (const a of approved) {
    const v = byKey.get(`${a.opportunityId}-${a.studentId}`);
    if (v && v.cancelled && !v.other) continue;
    taken[a.opportunityId] += 1;
  }
  return taken;
}

async function seatsTaken(opportunityId) {
  return (await seatsTakenMap([opportunityId]))[opportunityId];
}

async function orgSupervisorUserIds(organizationId) {
  const list = await prisma.orgSupervisor.findMany({ where: { organizationId }, select: { userId: true } });
  return list.map((s) => s.userId);
}

/** Closes applications to a full opportunity. Returns true when it closed it. */
async function closeIfFull(opportunityId, actorId) {
  const opp = await prisma.trainingOpportunity.findUnique({ where: { id: opportunityId }, include: { organization: true } });
  if (!opp || opp.status !== 'OPEN') return false;
  if ((await seatsTaken(opportunityId)) < opp.seats) return false;

  const waiting = await prisma.application.findMany({
    where: { opportunityId, status: { in: ['PENDING', 'NOMINATED'] } },
    include: { student: { select: { userId: true } } },
  });
  await prisma.$transaction([
    prisma.trainingOpportunity.update({ where: { id: opportunityId }, data: { status: 'CLOSED', autoClosed: true } }),
    prisma.application.updateMany({ where: { id: { in: waiting.map((a) => a.id) } }, data: { status: 'REJECTED' } }),
  ]);

  await logAction(actorId, 'OPPORTUNITY_AUTO_CLOSED', 'TrainingOpportunity', opportunityId, { closedApplications: waiting.length });
  await Promise.all(waiting.map((a) =>
    notify(a.student.userId, `اكتملت مقاعد فرصة «${opp.title}» في ${opp.organization.name}، وأُغلق التقديم عليها.`)
  ));
  const orgUsers = await orgSupervisorUserIds(opp.organizationId);
  await Promise.all(orgUsers.map((uid) =>
    notify(uid, `اكتملت مقاعد فرصة «${opp.title}» وأُغلق التقديم عليها تلقائياً. لإعادة فتحها زد عدد المقاعد.`)
  ));
  return true;
}

/** Reopens an auto-closed opportunity when a seat is free again (and the deadline has not passed). */
async function reopenIfSeatFreed(opportunityId, actorId) {
  const opp = await prisma.trainingOpportunity.findUnique({ where: { id: opportunityId } });
  if (!opp || opp.status !== 'CLOSED' || !opp.autoClosed) return false;
  if (opp.deadline && todayDate() > dateOnly(opp.deadline)) return false;
  if ((await seatsTaken(opportunityId)) >= opp.seats) return false;

  await prisma.trainingOpportunity.update({ where: { id: opportunityId }, data: { status: 'OPEN', autoClosed: false } });
  await logAction(actorId, 'OPPORTUNITY_REOPENED', 'TrainingOpportunity', opportunityId);
  const orgUsers = await orgSupervisorUserIds(opp.organizationId);
  await Promise.all(orgUsers.map((uid) =>
    notify(uid, `تحرر مقعد في فرصة «${opp.title}»، وأُعيد فتح التقديم عليها.`)
  ));
  return true;
}

module.exports = { seatsTakenMap, seatsTaken, closeIfFull, reopenIfSeatFreed };
