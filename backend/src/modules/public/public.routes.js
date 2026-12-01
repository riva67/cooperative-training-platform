const router = require('express').Router();
const prisma = require('../../config/prisma');
const asyncHandler = require('../../utils/asyncHandler');

// GET /public/overview  -> data for the public home page (no login):
//   real counts, the active training providers and the open opportunities.
// Only organizations whose account the administrator approved are shown; no personal data is returned.
router.get(
  '/overview',
  asyncHandler(async (req, res) => {
    const activeOrg = { supervisors: { some: { user: { isActive: true } } } };

    const [academicSupervisors, organizationsCount, trainees, openOpportunities, organizations, opportunities] =
      await Promise.all([
        prisma.academicSupervisor.count({ where: { user: { isActive: true } } }),
        prisma.organization.count({ where: activeOrg }),
        prisma.trainingAssignment.count({ where: { status: { not: 'CANCELLED' } } }),
        prisma.trainingOpportunity.count({ where: { status: 'OPEN', organization: activeOrg } }),
        prisma.organization.findMany({
          where: activeOrg,
          select: {
            id: true, name: true, type: true, sector: true, city: true,
            opportunities: {
              select: { status: true, _count: { select: { assignments: { where: { status: { not: 'CANCELLED' } } } } } },
            },
          },
          orderBy: { id: 'asc' },
        }),
        prisma.trainingOpportunity.findMany({
          where: { status: 'OPEN', organization: activeOrg },
          select: {
            id: true, title: true, type: true, seats: true, startDate: true, endDate: true, deadline: true,
            location: true, target: true,
            organization: { select: { name: true, city: true } },
          },
          orderBy: [{ deadline: 'asc' }, { id: 'desc' }],
          take: 6,
        }),
      ]);

    res.json({
      stats: { academicSupervisors, organizations: organizationsCount, trainees, openOpportunities },
      organizations: organizations.map(({ opportunities: opps, ...o }) => ({
        ...o,
        openOpportunities: opps.filter((x) => x.status === 'OPEN').length,
        trainees: opps.reduce((sum, x) => sum + x._count.assignments, 0),
      })),
      opportunities,
    });
  })
);

module.exports = router;
