import { describe, expect, it } from 'vitest';
import {
  diagnosticServiceRequestCreateSchema,
  examinationCreateSchema,
  examinationFieldsSchema,
  labRejectSchema,
  labResultSchema,
  prescriptionCreateSchema,
  prescriptionItemSchema,
  visitCompleteSchema,
} from '@clinic/shared';

describe('clinical workflow contracts', () => {
  it('accepts configured optional examination fields and multiple diagnoses', () => {
    const result = examinationCreateSchema.safeParse({
      visitId: 'visit-1',
      findings: 'No acute findings',
      optionalFields: { skinExam: 'Clear' },
      diagnoses: [
        { description: 'Primary diagnosis', type: 'PRIMARY' },
        { description: 'Secondary diagnosis', type: 'SECONDARY' },
      ],
    });

    expect(result.success).toBe(true);
  });

  it('rejects duplicate optional examination field keys', () => {
    expect(examinationFieldsSchema.safeParse([
      { key: 'skinExam', label: 'Skin examination' },
      { key: 'skinExam', label: 'Other label' },
    ]).success).toBe(false);
  });

  it('requires exactly one medicine source for a prescription item', () => {
    expect(
      prescriptionItemSchema.safeParse({
        medicineId: 'medicine-1',
        customMedicineName: 'Manual medicine',
        dose: '1 tablet',
        frequency: 'Twice daily',
        quantity: 10,
      }).success,
    ).toBe(false);

    expect(
      prescriptionItemSchema.safeParse({
        customMedicineName: 'Manual medicine',
        form: 'TABLET',
        strength: '250 mg',
        dose: '1 tablet',
        frequency: 'Twice daily',
        quantity: 10,
      }).success,
    ).toBe(true);
  });

  it('defaults allergy acknowledgement to false for prescription creation', () => {
    const result = prescriptionCreateSchema.parse({
      visitId: 'visit-1',
      items: [{
        customMedicineName: 'Manual medicine',
        form: 'TABLET',
        dose: '1 tablet',
        frequency: 'Daily',
        quantity: 1,
      }],
    });

    expect(result.acknowledgeAllergies).toBe(false);
  });

  it('requires a valid result, unit when supplied, and an explicit rejection reason', () => {
    expect(labResultSchema.safeParse({ resultValue: '5.2', resultUnit: 'mmol/L' }).success).toBe(true);
    expect(labResultSchema.safeParse({ resultValue: '' }).success).toBe(false);
    expect(labRejectSchema.safeParse({ reason: 'Too short' }).success).toBe(true);
    expect(labRejectSchema.safeParse({ reason: '  ' }).success).toBe(false);
  });

  it('requires diagnostic service requests to identify an original visit', () => {
    expect(diagnosticServiceRequestCreateSchema.safeParse({ visitId: 'visit-1', serviceId: 'service-1' }).success).toBe(true);
    expect(diagnosticServiceRequestCreateSchema.safeParse({ serviceId: 'service-1' }).success).toBe(false);
  });

  it('requires pending-service acknowledgement to be explicit before visit completion', () => {
    expect(visitCompleteSchema.parse({}).acknowledgePendingServices).toBe(false);
    expect(visitCompleteSchema.safeParse({ acknowledgePendingServices: 'yes' }).success).toBe(false);
  });
});
