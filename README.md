# Cooperative Training Management Platform
# منصة إدارة التدريب التعاوني

**Project 45 – Applied Projects Committee, Najran University (Applied College – Computer Department)**

<div dir="rtl">

منصة ويب تربط **الطالب** و**المشرف الأكاديمي** و**جهة التدريب** في مكان واحد، ويديرها **مسؤول النظام**:
إسناد الطلاب للمشرفين ← نشر فرص التدريب ← تقديم الطالب ← ترشيح المشرف ← قبول الجهة ← التكليف ← الحضور والتقارير والزيارات الميدانية
ونماذج الجامعة ← الدرجة النهائية ← مؤشرات الأثر (عدد الفرص، نسبة الإكمال، رضا جهات التدريب، نسبة التوظيف بعد التدريب).

**التقنيات:** React + Tailwind CSS للواجهات، Node.js + Express.js للخادم، PostgreSQL لقاعدة البيانات (عبر Prisma).

</div>

---

A web platform that connects the **student**, the **academic supervisor** and the **training provider**, managed by an
**administrator**: training opportunities → applications → nomination → acceptance → placement → attendance, reports,
field visits and evaluation forms → final grade → impact indicators.

## Repository structure

```
cooperative-training-platform/
├── backend/               Node.js + Express + Prisma + PostgreSQL (REST API, port 4000)
└── portals/
    ├── main/              Home page, login and sign-up for every role        (port 5174)
    ├── student/           Student portal                                      (port 5173)
    ├── provider/          Training-provider portal (جهة التدريب)               (port 5175)
    ├── supervisor/        Academic-supervisor portal (المشرف الأكاديمي)         (port 5177)
    └── admin/             Administrator portal (مسؤول النظام)                   (port 5176)
```

Everybody logs in on the **main portal**; it then opens the portal of the user's role.
Each folder is an independent project with its own `package.json` and `.env.example`.

## Requirements

- Node.js 20 or newer
- Docker Desktop (runs PostgreSQL), or a local PostgreSQL 16

## Run it locally

```bash
# 1) backend (first time)
cd backend
npm install
cp .env.example .env          # set JWT_SECRET; the default DATABASE_URL works with Docker
docker compose up -d          # starts PostgreSQL
npx prisma migrate dev        # creates the tables
npm run db:seed               # test accounts
npm run dev                   # http://localhost:4000  (API docs: http://localhost:4000/docs)
npm run db:demo               # optional, in a second terminal: demo data for every portal

# 2) each portal, in its own terminal (first time: npm install, and cp .env.example .env)
cd portals/main        && npm install && npm run dev   # http://localhost:5174  ← open this one
cd portals/student     && npm install && npm run dev
cd portals/provider    && npm install && npm run dev
cd portals/supervisor  && npm install && npm run dev
cd portals/admin       && npm install && npm run dev
```

On Windows (PowerShell / cmd) use `copy .env.example .env` instead of `cp`, and make sure Docker Desktop is running
before `docker compose up -d`. If PostgreSQL is also installed on Windows it may already use port 5432; stop that
service or change `DATABASE_URL` in `backend/.env`.

If a login returns **"Internal server error"**, the API cannot reach the database or the tables are missing:
start the database (`docker compose up -d`), then run `npx prisma migrate dev` and `npm run db:seed` in `backend/`.

In `backend/.env`, `CORS_ORIGIN` must list the five portal addresses:
`http://localhost:5173,http://localhost:5174,http://localhost:5175,http://localhost:5176,http://localhost:5177`

## Presentation data

`npm run db:presentation -- --confirm` (in `backend/`) **deletes all data** and creates a realistic start for presenting.
Dates are computed from the day it runs, so run it on the morning of the presentation.
Password for every account: `Coop@1448`.

| Role | E-mail | Name |
|---|---|---|
| Administrator | coop.admin@nu.edu.sa | إدارة التدريب التعاوني |
| Academic supervisor — no students yet | f.almansour@nu.edu.sa | د. فهد سعيد آل منصور |
| Academic supervisor — two trainees | m.alqahtani@nu.edu.sa | د. منى حسن القحطاني |
| New student — no supervisor yet | 445102367@nu.edu.sa | عبدالرحمن علي اليامي |
| Trainee — about two weeks of training | 444101985@nu.edu.sa | ريان ناصر آل عباس |
| Completed last semester (evaluated, graded, employed) | 444102214@nu.edu.sa | شهد محمد الزهراني |
| Training provider – شركة رؤى المستقبل للحلول التقنية | training@ruaa-tech.sa | م. ريم عبدالله الشهري |

Two more companies (مؤسسة سحابة الجنوب لخدمات الحوسبة، شركة بيانات الواحة للتحليلات) each have an open opportunity.
Do not run the automated tests on the presentation database: they need the development accounts below.

## Development and test accounts (password for all: `Password123!`)

Created by `npm run db:seed`. The automated tests use them. For presenting, use the accounts of **Presentation data** above.

| Role | E-mail |
|---|---|
| Administrator | admin@coop.test |
| Student | student@coop.test |
| Academic supervisor | academic@coop.test |
| Training provider | company@coop.test |

After `npm run db:demo`: trainee `noura@coop.test`, students `sara@coop.test`, `reem@coop.test`, `joud@coop.test`
(assigned to `academic@coop.test`), `lama@coop.test` (no supervisor yet, to assign in «إسناد الطلاب»),
and pending registration requests for the administrator.

## Automated tests (backend running)

223 automated checks in four suites, run on the development accounts (`npm run db:seed`).

```bash
cd backend
npm run test:smoke      # login, roles, permissions, assignments, logs
npm run test:flow       # full training lifecycle
npm run test:provider   # account approval, provider portal, impact indicators
npm run test:tasks      # training tasks and documented activities
```

## Main features

| Feature | Where |
|---|---|
| Sign-up with administrator approval (supervisors and providers), organization type | main, admin |
| Training opportunities with seats and application deadline; a full opportunity closes by itself and a cancelled training frees its seat | provider, student |
| Students assigned to an academic supervisor by the administrator (a new supervisor has no students until then) | admin, supervisor |
| Applications → nomination (the student's own supervisor, by GPA) → acceptance (provider) → training approval «اعتماد التدريب» (admin) | student, supervisor, provider, admin |
| Accepting a student closes the student's other open applications (one placement, no blocked seats) | provider, student |
| No new applications once a student is accepted or after the training has ended | student |
| Daily check-in / check-out **only within the training site's range on the map (geofence, per opportunity)**, attendance corrections, absence warnings | student, provider, supervisor |
| Weekly / final reports with files, review and resubmission; provider reports with an attached file (PDF / Word / image) | student, supervisor, provider |
| Training tasks (given by the provider, tracked by the student) and activities documented with photos | provider, student, supervisor |
| Field visits: booked by the supervisor, answered by the provider | supervisor, provider |
| University forms: (1) trainee commencement, (2) provider evaluation with signature; training letter from the college to the training provider | provider, supervisor, student |
| Final grade (out of 100) and post-training employment | supervisor, student |
| Archive mode once the training is completed: the student's account becomes read-only, with the grade, the final report and the letter | student |
| Notifications in Arabic (bell in every portal), messaging with attachments, audit log | all |
| Impact indicators: opportunities, completion rate, provider satisfaction, employment rate | admin, supervisor |
| One green visual identity across the five portals | all |

## Team

Developed by the Project 45 team. The history of each part is kept in this repository
(original repositories: backend – riva67, main portal and student-portal design – Ghadah000 / shaima-08,
provider portal – Shahad1-445, supervisor-portal design – ssrrs0283-dev).
