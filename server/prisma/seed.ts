/**
 * Development / testing seed.
 *
 * Idempotent: roles, permissions, settings, catalog and demo patients are
 * upserted, and demo transactional data is only created once. NEVER run this
 * against production data.
 */
import {
  AgeUnit,
  AllergySeverity,
  CommissionBasis,
  CommissionType,
  EmployeeStatus,
  Gender,
  LabPriority,
  LabItemStatus,
  LabRequestStatus,
  MedicineForm,
  PrismaClient,
  VisitPriority,
  VisitStatus,
  VisitType,
  AppointmentStatus,
} from '@prisma/client';
import { ALL_PERMISSIONS, ROLE_TEMPLATES, type PermissionKey } from '@clinic/shared';
import { hashPassword } from '../src/lib/password';

const prisma = new PrismaClient();

const DEFAULT_PASSWORD = process.env.SEED_DEFAULT_PASSWORD ?? 'Clinic@12345';

function pad(value: number, size = 6): string {
  return String(value).padStart(size, '0');
}

async function seedPermissions() {
  for (const permission of ALL_PERMISSIONS) {
    await prisma.permission.upsert({
      where: { key: permission.key },
      create: {
        key: permission.key,
        module: permission.module,
        action: permission.action,
        description: permission.description,
      },
      update: { module: permission.module, action: permission.action },
    });
  }
}

async function seedRoles() {
  const allPermissions = await prisma.permission.findMany({ select: { id: true, key: true } });
  const byKey = new Map(allPermissions.map((permission) => [permission.key, permission.id]));

  for (const template of ROLE_TEMPLATES) {
    const keys: PermissionKey[] =
      template.permissions === '*' ? (ALL_PERMISSIONS.map((p) => p.key) as PermissionKey[]) : template.permissions;
    const permissionIds = keys
      .map((key) => byKey.get(key))
      .filter((id): id is string => Boolean(id));

    await prisma.role.upsert({
      where: { name: template.name },
      create: {
        name: template.name,
        label: template.label,
        description: template.description,
        isSystem: true,
        permissions: { connect: permissionIds.map((id) => ({ id })) },
      },
      update: {
        label: template.label,
        description: template.description,
        isSystem: true,
        permissions: { set: permissionIds.map((id) => ({ id })) },
      },
    });
  }
}

async function seedSettings() {
  await prisma.clinicSetting.upsert({
    where: { id: 'default' },
    create: {
      id: 'default',
      clinicName: 'کلینیک شفاخانه صحت',
      address: 'کابل، افغانستان',
      phone: '+93 20 000 0000',
      email: 'info@clinic.af',
      defaultCurrency: 'AFN',
      secondaryCurrency: 'USD',
      defaultExchangeRate: 70,
      timezone: 'Asia/Kabul',
      defaultLanguage: 'fa-AF',
      workingHours: {
        saturday: { open: '08:00', close: '16:00', closed: false },
        sunday: { open: '08:00', close: '16:00', closed: false },
        monday: { open: '08:00', close: '16:00', closed: false },
        tuesday: { open: '08:00', close: '16:00', closed: false },
        wednesday: { open: '08:00', close: '16:00', closed: false },
        thursday: { open: '08:00', close: '13:00', closed: false },
        friday: { open: '00:00', close: '00:00', closed: true },
      },
    },
    update: {},
  });

  for (const [name, currency, opening] of [
    ['صندوق افغانی', 'AFN', 0],
    ['صندوق دالر', 'USD', 0],
  ] as const) {
    await prisma.cashDrawer.upsert({
      where: { name },
      create: { name, currency, openingBalance: opening, currentBalance: opening },
      update: {},
    });
  }
}

async function seedCatalog() {
  // Departments
  const departments = ['عمومی', 'طبابت', 'پرستاری', 'لابراتوار', 'دواخانه', 'پذیرش', 'مالی'];
  for (const name of departments) {
    await prisma.department.upsert({ where: { name }, create: { name }, update: {} });
  }
  const general = await prisma.department.findUnique({ where: { name: 'عمومی' } });

  // Services
  const services: Array<{ code: string; name: string; category: string; price: number }> = [
    { code: 'CONS-GEN', name: 'معاینه عمومی', category: 'CONSULTATION', price: 300 },
    { code: 'CONS-SPE', name: 'معاینه متخصص', category: 'CONSULTATION', price: 500 },
    { code: 'PROC-DRESS', name: 'پانسمان زخم', category: 'PROCEDURE', price: 200 },
    { code: 'PROC-INJ', name: 'تزریق', category: 'PROCEDURE', price: 100 },
  ];
  for (const service of services) {
    await prisma.service.upsert({
      where: { code: service.code },
      create: {
        code: service.code,
        name: service.name,
        category: service.category,
        price: service.price,
        currency: 'AFN',
        departmentId: general?.id ?? null,
      },
      update: { name: service.name, price: service.price },
    });
  }

  // Laboratory tests
  const labTests: Array<{
    code: string;
    name: string;
    price: number;
    unit: string;
    referenceRange: string;
    specimenType: string;
  }> = [
    { code: 'CBC', name: 'تجزیه خون کامل', price: 400, unit: 'cells/L', referenceRange: '4.0-11.0', specimenType: 'Blood' },
    { code: 'FBS', name: 'قند خون ناشتا', price: 250, unit: 'mg/dL', referenceRange: '70-110', specimenType: 'Blood' },
    { code: 'URINE', name: 'تجزیه ادرار', price: 200, unit: '-', referenceRange: 'Normal', specimenType: 'Urine' },
    { code: 'HGB', name: 'هیموگلوبین', price: 300, unit: 'g/dL', referenceRange: '12-16', specimenType: 'Blood' },
  ];
  for (const test of labTests) {
    await prisma.laboratoryTest.upsert({
      where: { code: test.code },
      create: { ...test, category: 'Hematology', turnaroundHours: 24 },
      update: { name: test.name, price: test.price },
    });
  }

  // Medicine categories
  for (const name of ['مسکن', 'انتی بیوتیک', 'ویتامین', 'معده']) {
    await prisma.medicineCategory.upsert({ where: { name }, create: { name }, update: {} });
  }
  const analgesic = await prisma.medicineCategory.findUnique({ where: { name: 'مسکن' } });
  const antibiotic = await prisma.medicineCategory.findUnique({ where: { name: 'انتی بیوتیک' } });

  // Suppliers
  const supplier = await prisma.supplier.upsert({
    where: { name: 'شرکت دوایی کابل' },
    create: { name: 'شرکت دوایی کابل', contactName: 'احمد ولی', phone: '+93 70 111 2222' },
    update: {},
  });

  // Medicines + a batch each
  const medicines: Array<{
    code: string;
    genericName: string;
    brandName: string;
    form: MedicineForm;
    strength: string;
    purchasePrice: number;
    salePrice: number;
    minStockLevel: number;
    categoryId: string | undefined;
    batch: { batchNumber: string; quantity: number; expiresInDays: number };
  }> = [
    {
      code: 'MED-PARA500',
      genericName: 'Paracetamol',
      brandName: 'Panadol',
      form: MedicineForm.TABLET,
      strength: '500mg',
      purchasePrice: 2,
      salePrice: 5,
      minStockLevel: 50,
      categoryId: analgesic?.id,
      batch: { batchNumber: 'B-PARA-001', quantity: 1000, expiresInDays: 400 },
    },
    {
      code: 'MED-AMOX500',
      genericName: 'Amoxicillin',
      brandName: 'Amoxil',
      form: MedicineForm.CAPSULE,
      strength: '500mg',
      purchasePrice: 5,
      salePrice: 12,
      minStockLevel: 40,
      categoryId: antibiotic?.id,
      batch: { batchNumber: 'B-AMOX-001', quantity: 400, expiresInDays: 300 },
    },
    {
      code: 'MED-VITC',
      genericName: 'Vitamin C',
      brandName: 'Redoxon',
      form: MedicineForm.TABLET,
      strength: '500mg',
      purchasePrice: 3,
      salePrice: 8,
      minStockLevel: 30,
      categoryId: undefined,
      batch: { batchNumber: 'B-VITC-001', quantity: 25, expiresInDays: 60 },
    },
  ];

  for (const medicine of medicines) {
    const created = await prisma.medicine.upsert({
      where: { code: medicine.code },
      create: {
        code: medicine.code,
        genericName: medicine.genericName,
        brandName: medicine.brandName,
        form: medicine.form,
        strength: medicine.strength,
        purchasePrice: medicine.purchasePrice,
        salePrice: medicine.salePrice,
        minStockLevel: medicine.minStockLevel,
        categoryId: medicine.categoryId ?? null,
      },
      update: { salePrice: medicine.salePrice },
    });

    const expirationDate = new Date();
    expirationDate.setDate(expirationDate.getDate() + medicine.batch.expiresInDays);

    await prisma.medicineBatch.upsert({
      where: { medicineId_batchNumber: { medicineId: created.id, batchNumber: medicine.batch.batchNumber } },
      create: {
        medicineId: created.id,
        batchNumber: medicine.batch.batchNumber,
        quantity: medicine.batch.quantity,
        purchasePrice: medicine.purchasePrice,
        salePrice: medicine.salePrice,
        expirationDate,
        supplierId: supplier.id,
      },
      update: {},
    });
  }
}

const DEMO_USERS: Array<{ username: string; fullName: string; role: string }> = [
  { username: 'admin', fullName: 'مدیر سیستم', role: 'SYSTEM_ADMIN' },
  { username: 'reception', fullName: 'مسؤول پذیرش', role: 'RECEPTIONIST' },
  { username: 'doctor', fullName: 'داکتر احمد', role: 'DOCTOR' },
  { username: 'nurse', fullName: 'نرس مریم', role: 'NURSE' },
  { username: 'lab', fullName: 'کارمند لابراتوار', role: 'LABORATORY_STAFF' },
  { username: 'pharmacy', fullName: 'دواپز کلینیک', role: 'PHARMACIST' },
  { username: 'accountant', fullName: 'حسابدار کلینیک', role: 'ACCOUNTANT' },
  { username: 'manager', fullName: 'مدیر کلینیک', role: 'CLINIC_MANAGER' },
];

async function seedUsers(): Promise<Record<string, string>> {
  const passwordHash = await hashPassword(DEFAULT_PASSWORD);
  const roleIds = new Map(
    (await prisma.role.findMany({ select: { id: true, name: true } })).map((role) => [role.name, role.id]),
  );

  const userIds: Record<string, string> = {};
  for (const account of DEMO_USERS) {
    const roleId = roleIds.get(account.role);
    if (!roleId) continue;
    const user = await prisma.user.upsert({
      where: { username_roleId: { username: account.username, roleId } },
      create: {
        username: account.username,
        fullName: account.fullName,
        roleId,
        passwordHash,
        mustChangePassword: false,
        email: `${account.username}@clinic.af`,
      },
      update: { fullName: account.fullName, roleId },
    });
    userIds[account.username] = user.id;
  }
  return userIds;
}

async function seedEmployees(userIds: Record<string, string>) {
  const general = await prisma.department.findUnique({ where: { name: 'عمومی' } });
  const laboratory = await prisma.department.findUnique({ where: { name: 'لابراتوار' } });
  const pharmacy = await prisma.department.findUnique({ where: { name: 'دواخانه' } });
  const finance = await prisma.department.findUnique({ where: { name: 'مالی' } });
  const roster: Array<{ code: string; username: string; firstName: string; lastName: string; position: string }> = [
    { code: 'EMP-0001', username: 'doctor', firstName: 'داکتر', lastName: 'احمد', position: 'داکتر عمومی' },
    { code: 'EMP-0002', username: 'nurse', firstName: 'نرس', lastName: 'مریم', position: 'نرس' },
    { code: 'EMP-0003', username: 'reception', firstName: 'مسؤول', lastName: 'پذیرش', position: 'پذیرش' },
    { code: 'EMP-0004', username: 'lab', firstName: 'کارمند', lastName: 'لابراتوار', position: 'کارمند لابراتوار' },
    { code: 'EMP-0005', username: 'pharmacy', firstName: 'دواپز', lastName: 'کلینیک', position: 'دواپز' },
    { code: 'EMP-0006', username: 'accountant', firstName: 'حسابدار', lastName: 'کلینیک', position: 'حسابدار' },
    { code: 'EMP-0007', username: 'manager', firstName: 'مدیر', lastName: 'کلینیک', position: 'مدیر کلینیک' },
  ];

  for (const member of roster) {
    const userId = userIds[member.username];
    if (!userId) continue;
    await prisma.employee.upsert({
      where: { employeeCode: member.code },
      create: {
        employeeCode: member.code,
        userId,
        firstName: member.firstName,
        lastName: member.lastName,
        position: member.position,
        departmentId:
          member.username === 'lab'
            ? laboratory?.id ?? general?.id ?? null
            : member.username === 'pharmacy'
              ? pharmacy?.id ?? general?.id ?? null
              : member.username === 'accountant' || member.username === 'manager'
                ? finance?.id ?? general?.id ?? null
                : general?.id ?? null,
        baseSalary: member.username === 'doctor' ? 40000 : 18000,
        commissionType: member.username === 'doctor' ? CommissionType.PERCENTAGE : CommissionType.NONE,
        commissionValue: member.username === 'doctor' ? 10 : 0,
        commissionBasis: member.username === 'doctor' ? CommissionBasis.PAYMENTS_COLLECTED : CommissionBasis.NONE,
        status: EmployeeStatus.ACTIVE,
      },
      update: {},
    });
  }
}

async function seedDemoPatients() {
  const existing = await prisma.patient.count();
  if (existing > 0) return;

  const people: Array<{
    firstName: string;
    lastName: string;
    fatherName: string;
    gender: Gender;
    age: number;
    phone: string;
    address: string;
    allergies: Array<{ allergen: string; severity: AllergySeverity }>;
  }> = [
    { firstName: 'علی', lastName: 'احمدی', fatherName: 'محمد', gender: Gender.MALE, age: 34, phone: '0700111001', address: 'کابل، کارته نو', allergies: [] },
    { firstName: 'فاطمه', lastName: 'کریمی', fatherName: 'عبدالله', gender: Gender.FEMALE, age: 28, phone: '0700111002', address: 'کابل، شهرنو', allergies: [{ allergen: 'Penicillin', severity: AllergySeverity.SEVERE }] },
    { firstName: 'محمد', lastName: 'نظری', fatherName: 'قاسم', gender: Gender.MALE, age: 45, phone: '0700111003', address: 'هرات', allergies: [] },
    { firstName: 'زهرا', lastName: 'حسینی', fatherName: 'جواد', gender: Gender.FEMALE, age: 52, phone: '0700111004', address: 'کابل، خیرخانه', allergies: [] },
    { firstName: 'احمد', lastName: 'صافی', fatherName: 'نصرالله', gender: Gender.MALE, age: 19, phone: '0700111005', address: 'ننگرهار', allergies: [] },
    { firstName: 'مریم', lastName: 'بلخی', fatherName: 'سید', gender: Gender.FEMALE, age: 61, phone: '0700111006', address: 'مزار شریف', allergies: [] },
  ];

  let counter = 1;
  for (const person of people) {
    const mrn = `MRN${pad(counter)}`;
    await prisma.patient.create({
      data: {
        mrn,
        firstName: person.firstName,
        lastName: person.lastName,
        fatherName: person.fatherName,
        gender: person.gender,
        approximateAge: person.age,
        ageUnit: AgeUnit.YEARS,
        phone: person.phone,
        address: person.address,
        allergies: {
          create: person.allergies.map((allergy) => ({
            allergen: allergy.allergen,
            severity: allergy.severity,
          })),
        },
      },
    });
    counter += 1;
  }

  await prisma.numberingSequence.upsert({
    where: { key: 'patient.mrn' },
    create: { key: 'patient.mrn', prefix: 'MRN', padding: 6, nextValue: counter },
    update: { nextValue: counter },
  });
}

async function seedDemoOperations(userIds: Record<string, string>) {
  const visitCount = await prisma.visit.count();
  if (visitCount > 0) return;

  const patients = await prisma.patient.findMany({ orderBy: { mrn: 'asc' }, take: 6 });
  const doctorId = userIds.doctor;
  if (patients.length === 0) return;

  const today = new Date();
  today.setHours(9, 0, 0, 0);

  const plan: Array<{ status: AppointmentStatus; visitStatus: VisitStatus | null; priority: VisitPriority; type: VisitType }> = [
    { status: AppointmentStatus.COMPLETED, visitStatus: VisitStatus.COMPLETED, priority: VisitPriority.NORMAL, type: VisitType.APPOINTMENT },
    { status: AppointmentStatus.WAITING, visitStatus: VisitStatus.WAITING, priority: VisitPriority.NORMAL, type: VisitType.APPOINTMENT },
    { status: AppointmentStatus.IN_EXAMINATION, visitStatus: VisitStatus.IN_EXAMINATION, priority: VisitPriority.NORMAL, type: VisitType.WALK_IN },
    { status: AppointmentStatus.ARRIVED, visitStatus: VisitStatus.CHECKED_IN, priority: VisitPriority.URGENT, type: VisitType.WALK_IN },
    { status: AppointmentStatus.BOOKED, visitStatus: null, priority: VisitPriority.NORMAL, type: VisitType.APPOINTMENT },
    { status: AppointmentStatus.BOOKED, visitStatus: null, priority: VisitPriority.NORMAL, type: VisitType.APPOINTMENT },
  ];

  for (let index = 0; index < patients.length; index += 1) {
    const patient = patients[index];
    const entry = plan[index];
    if (!patient || !entry) continue;

    const scheduledAt = new Date(today.getTime() + index * 30 * 60 * 1000);
    const appointment = await prisma.appointment.create({
      data: {
        patientId: patient.id,
        doctorId: doctorId ?? null,
        scheduledAt,
        durationMinutes: 20,
        status: entry.status,
        reason: 'معاینه عمومی',
        checkedInAt: entry.visitStatus ? scheduledAt : null,
      },
    });

    if (entry.visitStatus) {
      await prisma.visit.create({
        data: {
          visitNumber: `VST${pad(index + 1)}`,
          patientId: patient.id,
          doctorId: doctorId ?? null,
          appointmentId: appointment.id,
          visitType: entry.type,
          status: entry.visitStatus,
          priority: entry.priority,
          chiefComplaint: 'تب و سرفه',
          checkedInAt: scheduledAt,
          startedAt: entry.visitStatus === VisitStatus.IN_EXAMINATION || entry.visitStatus === VisitStatus.COMPLETED ? scheduledAt : null,
          completedAt: entry.visitStatus === VisitStatus.COMPLETED ? new Date(scheduledAt.getTime() + 15 * 60 * 1000) : null,
        },
      });
    }
  }

  await prisma.numberingSequence.upsert({
    where: { key: 'visit.number' },
    create: { key: 'visit.number', prefix: 'VST', padding: 6, nextValue: patients.length + 1 },
    update: { nextValue: patients.length + 1 },
  });

  // A pending lab request so the laboratory dashboard has data.
  const labTest = await prisma.laboratoryTest.findFirst({ where: { code: 'CBC' } });
  const firstPatient = patients[0];
  if (labTest && firstPatient) {
    await prisma.labRequest.create({
      data: {
        requestNumber: 'LAB000001',
        patientId: firstPatient.id,
        doctorId: doctorId ?? null,
        status: LabRequestStatus.PENDING,
        priority: LabPriority.ROUTINE,
        items: {
          create: [{ labTestId: labTest.id, price: labTest.price, status: LabItemStatus.PENDING }],
        },
      },
    });
    await prisma.numberingSequence.upsert({
      where: { key: 'lab.request' },
      create: { key: 'lab.request', prefix: 'LAB', padding: 6, nextValue: 2 },
      update: { nextValue: 2 },
    });
  }
}

async function seedNotifications() {
  const count = await prisma.notification.count();
  if (count > 0) return;
  const settings = await prisma.clinicSetting.findUnique({ where: { id: 'default' } });
  await prisma.notification.createMany({
    data: [
      {
        roleName: 'PHARMACIST',
        title: 'موجودی کم',
        message: 'موجودی دوا ویتامین C کمتر از حد مجاز است.',
      },
      {
        roleName: null,
        title: `خوش آمدید ${settings?.clinicName ?? ''}`.trim(),
        message: 'به سیستم مدیریت کلینیک خوش آمدید.',
      },
    ],
  });
}

async function main() {
  console.log('Seeding permissions...');
  await seedPermissions();
  console.log('Seeding roles...');
  await seedRoles();
  console.log('Seeding settings & cash drawers...');
  await seedSettings();
  console.log('Seeding catalog...');
  await seedCatalog();
  console.log('Seeding users...');
  const userIds = await seedUsers();
  console.log('Seeding employees...');
  await seedEmployees(userIds);
  console.log('Seeding demo patients...');
  await seedDemoPatients();
  console.log('Seeding demo operations...');
  await seedDemoOperations(userIds);
  console.log('Seeding notifications...');
  await seedNotifications();
  console.log(`Done. Demo accounts use the password: ${DEFAULT_PASSWORD}`);
}

main()
  .catch((error) => {
    console.error('Seed failed', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
