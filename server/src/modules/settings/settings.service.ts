import type { ClinicSetting, Prisma } from '@prisma/client';
import type { ClinicSettingsDto, ClinicSettingUpdateInput } from '@clinic/shared';
import { writeAudit } from '../../lib/audit';
import { prisma } from '../../lib/prisma';
import { getClinicSettings } from '../../lib/settings';

type SettingRow = ClinicSetting;

function emptyToNull(value: string | undefined): string | null | undefined {
  if (value === undefined) return undefined;
  return value === '' ? null : value;
}

export function serializeSettings(row: SettingRow): ClinicSettingsDto {
  return {
    id: row.id,
    clinicName: row.clinicName,
    logoPath: row.logoPath,
    address: row.address,
    phone: row.phone,
    email: row.email,
    website: row.website,
    licenseNumber: row.licenseNumber,
    defaultCurrency: row.defaultCurrency,
    secondaryCurrency: row.secondaryCurrency,
    defaultExchangeRate: row.defaultExchangeRate.toString(),
    timezone: row.timezone,
    defaultLanguage: row.defaultLanguage,
    workingHours: (row.workingHours as ClinicSettingsDto['workingHours']) ?? null,
    vitalUnits: (row.vitalUnits as ClinicSettingsDto['vitalUnits']) ?? { temperature: 'C', weight: 'kg', height: 'cm' },
    examinationFields: (row.examinationFields as ClinicSettingsDto['examinationFields']) ?? [],
    patientPrefix: row.patientPrefix,
    invoicePrefix: row.invoicePrefix,
    receiptPrefix: row.receiptPrefix,
    prescriptionPrefix: row.prescriptionPrefix,
    labPrefix: row.labPrefix,
    visitPrefix: row.visitPrefix,
    purchasePrefix: row.purchasePrefix,
    payrollPrefix: row.payrollPrefix,
    prescriptionTemplate: row.prescriptionTemplate,
    invoiceTemplate: row.invoiceTemplate,
    labReportTemplate: row.labReportTemplate,
  };
}

export async function getSettings(): Promise<ClinicSettingsDto> {
  return serializeSettings(await getClinicSettings());
}

export async function getClinicalUnits(): Promise<ClinicSettingsDto['vitalUnits']> {
  const settings = await getClinicSettings();
  return (settings.vitalUnits as ClinicSettingsDto['vitalUnits']) ?? { temperature: 'C', weight: 'kg', height: 'cm' };
}

export async function getClinicalExaminationFields(): Promise<ClinicSettingsDto['examinationFields']> {
  const settings = await getClinicSettings();
  return (settings.examinationFields as ClinicSettingsDto['examinationFields']) ?? [];
}

export async function updateSettings(
  input: ClinicSettingUpdateInput,
  actorId: string,
): Promise<ClinicSettingsDto> {
  const before = await getClinicSettings();

  const data: Prisma.ClinicSettingUpdateInput = {
    clinicName: input.clinicName,
    logoPath: emptyToNull(input.logoPath),
    address: emptyToNull(input.address),
    phone: emptyToNull(input.phone),
    email: emptyToNull(input.email),
    website: emptyToNull(input.website),
    licenseNumber: emptyToNull(input.licenseNumber),
    prescriptionTemplate: emptyToNull(input.prescriptionTemplate),
    invoiceTemplate: emptyToNull(input.invoiceTemplate),
    labReportTemplate: emptyToNull(input.labReportTemplate),
    defaultCurrency: input.defaultCurrency,
    secondaryCurrency: input.secondaryCurrency,
    defaultExchangeRate: input.defaultExchangeRate,
    timezone: input.timezone,
    defaultLanguage: input.defaultLanguage,
    workingHours: input.workingHours,
    vitalUnits: input.vitalUnits as Prisma.InputJsonValue | undefined,
    examinationFields: input.examinationFields as Prisma.InputJsonValue | undefined,
    patientPrefix: input.patientPrefix,
    invoicePrefix: input.invoicePrefix,
    receiptPrefix: input.receiptPrefix,
    prescriptionPrefix: input.prescriptionPrefix,
    labPrefix: input.labPrefix,
    visitPrefix: input.visitPrefix,
    purchasePrefix: input.purchasePrefix,
    payrollPrefix: input.payrollPrefix,
  };

  const updated = await prisma.clinicSetting.update({ where: { id: 'default' }, data });

  await writeAudit({
    userId: actorId,
    action: 'settings.update',
    entity: 'ClinicSetting',
    entityId: updated.id,
    summary: 'Clinic settings updated',
    before: serializeSettings(before),
    after: serializeSettings(updated),
  });

  return serializeSettings(updated);
}
