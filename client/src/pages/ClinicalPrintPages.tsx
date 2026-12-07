import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Button, Card } from '../components/ui';
import { useLanguage } from '../context/LanguageContext';
import { apiGet, getErrorMessage } from '../lib/api';
import { formatDateTime } from '../lib/format';

interface ClinicPrintHeader {
  clinicName: string;
  address: string | null;
  phone: string | null;
  email: string | null;
  licenseNumber: string | null;
}

interface PrescriptionPrintData {
  clinic: ClinicPrintHeader;
  prescription: {
    prescriptionNumber: string;
    status: string;
    createdAt: string;
    notes: string | null;
    patient: { mrn: string; firstName: string; lastName: string; gender: string; approximateAge: number | null; ageUnit: string | null };
    doctor: { fullName: string } | null;
    visit: { visitNumber: string } | null;
    items: Array<{
      id: string;
      status: string;
      medicineId: string | null;
      customMedicineName: string | null;
      form: string | null;
      strength: string | null;
      dose: string;
      route: string | null;
      frequency: string;
      durationDays: number | null;
      quantity: number;
      instructions: string | null;
      medicine: { genericName: string; brandName: string | null; form: string; strength: string | null } | null;
    }>;
  };
}

interface LabReportPrintData {
  clinic: ClinicPrintHeader;
  request: {
    requestNumber: string;
    status: string;
    priority: string;
    createdAt: string;
    patient: { mrn: string; firstName: string; lastName: string; gender: string; approximateAge: number | null; ageUnit: string | null };
    doctor: { fullName: string } | null;
    visit: { visitNumber: string } | null;
    items: Array<{
      id: string;
      status: string;
      sampleNumber: string | null;
      sampleCollectedAt: string | null;
      resultValue: string | null;
      resultUnit: string | null;
      resultNotes: string | null;
      referenceRange: string | null;
      isAbnormal: boolean;
      resultedAt: string | null;
      approvedAt: string | null;
      labTest: { name: string; unit: string | null; referenceRange: string | null; specimenType: string | null };
    }>;
  };
}

function PrintShell({ children }: { children: React.ReactNode }) {
  const { t } = useLanguage();
  return (
    <>
      <style>{`@media print{body *{visibility:hidden!important}.clinical-print,.clinical-print *{visibility:visible!important}.clinical-print{position:absolute;inset:0;width:100%;margin:0;padding:0}.no-print{display:none!important}}`}</style>
      <main className="clinical-print mx-auto max-w-4xl space-y-4 p-6 text-slate-900">
        <div className="no-print flex justify-end"><Button onClick={() => window.print()}>{t('print.print')}</Button></div>
        {children}
      </main>
    </>
  );
}

function PrintHeader({ clinic, title, number }: { clinic: ClinicPrintHeader; title: string; number: string }) {
  return (
    <header className="border-b-2 border-slate-800 pb-4 text-center">
      <h1 className="text-2xl font-bold">{clinic.clinicName}</h1>
      <p className="mt-1 text-lg">{title} · {number}</p>
      <p className="mt-2 text-sm">{[clinic.address, clinic.phone, clinic.email, clinic.licenseNumber].filter(Boolean).join(' · ')}</p>
    </header>
  );
}

function PrintError({ message }: { message: string }) {
  return <Card className="p-6"><p className="text-danger-700">{message}</p></Card>;
}

export function PrescriptionPrintPage() {
  const { t } = useLanguage();
  const { id = '' } = useParams();
  const query = useQuery({
    queryKey: ['prescriptions', id, 'print'],
    enabled: Boolean(id),
    queryFn: () => apiGet<PrescriptionPrintData>(`/prescriptions/${id}/print`),
  });
  if (query.isLoading) return <p className="p-8 text-center">{t('print.loadingPrescription')}</p>;
  if (query.error || !query.data) return <PrintError message={getErrorMessage(query.error)} />;
  const { prescription, clinic } = query.data;
  return (
    <PrintShell>
      <PrintHeader clinic={clinic} title={t('print.prescriptionTitle')} number={prescription.prescriptionNumber} />
      <section className="grid gap-2 border-b pb-4 text-sm sm:grid-cols-2">
        <p>{t('print.patient')}: {prescription.patient.firstName} {prescription.patient.lastName}</p>
        <p>{t('print.recordNumber')}: {prescription.patient.mrn}</p>
        <p>{t('print.doctor')}: {prescription.doctor?.fullName ?? '—'}</p>
        <p>{t('print.visit')}: {prescription.visit?.visitNumber ?? '—'}</p>
        <p>{t('print.date')}: {formatDateTime(prescription.createdAt)}</p>
        <p>{t('print.status')}: {t(`dispense.status.${prescription.status}`, prescription.status)}</p>
      </section>
      <table className="w-full border-collapse text-sm">
        <thead><tr>{[t('print.medicine'), t('print.formStrength'), t('print.doseRoute'), t('print.frequencyDuration'), t('print.quantity'), t('print.instructions')].map((head) => <th key={head} className="border p-2 text-start">{head}</th>)}</tr></thead>
        <tbody>
          {prescription.items.filter((item) => item.status !== 'CANCELLED').map((item) => (
            <tr key={item.id}>
              <td className="border p-2">{item.medicine?.brandName ?? item.medicine?.genericName ?? item.customMedicineName}</td>
              <td className="border p-2">{item.form ?? item.medicine?.form ?? '—'} {item.strength ?? item.medicine?.strength ?? ''}</td>
              <td className="border p-2">{item.dose} · {item.route ?? '—'}</td>
              <td className="border p-2">{item.frequency}{item.durationDays ? ` · ${item.durationDays} ${t('print.days')}` : ''}</td>
              <td className="border p-2">{item.quantity}</td>
              <td className="border p-2">{item.instructions ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {prescription.notes ? <p className="text-sm">{t('print.notes')}: {prescription.notes}</p> : null}
      <footer className="mt-12 flex justify-between border-t pt-4 text-sm"><span>{t('print.doctorSignature')}</span><span>{prescription.doctor?.fullName ?? ''}</span></footer>
    </PrintShell>
  );
}

export function LaboratoryReportPrintPage() {
  const { t } = useLanguage();
  const { id = '' } = useParams();
  const query = useQuery({
    queryKey: ['laboratory', id, 'print'],
    enabled: Boolean(id),
    queryFn: () => apiGet<LabReportPrintData>(`/laboratory/requests/${id}/print`),
  });
  if (query.isLoading) return <p className="p-8 text-center">{t('print.loadingLab')}</p>;
  if (query.error || !query.data) return <PrintError message={getErrorMessage(query.error)} />;
  const { request, clinic } = query.data;
  const allApproved = request.items.every((item) => item.status === 'APPROVED' || item.status === 'CANCELLED');
  return (
    <PrintShell>
      <PrintHeader clinic={clinic} title={t('print.labReport')} number={request.requestNumber} />
      <section className="grid gap-2 border-b pb-4 text-sm sm:grid-cols-2">
        <p>{t('print.patient')}: {request.patient.firstName} {request.patient.lastName}</p>
        <p>{t('print.recordNumber')}: {request.patient.mrn}</p>
        <p>{t('print.doctor')}: {request.doctor?.fullName ?? '—'}</p>
        <p>{t('print.visit')}: {request.visit?.visitNumber ?? '—'}</p>
        <p>{t('print.requestDate')}: {formatDateTime(request.createdAt)}</p>
        <p>{t('print.status')}: {allApproved ? t('print.approved') : t('print.awaitingCompletion')}</p>
      </section>
      <table className="w-full border-collapse text-sm">
        <thead><tr>{[t('print.test'), t('print.sample'), t('print.result'), t('print.unit'), t('print.referenceRange'), t('print.status'), t('print.description')].map((head) => <th key={head} className="border p-2 text-start">{head}</th>)}</tr></thead>
        <tbody>
          {request.items.map((item) => (
            <tr key={item.id}>
              <td className="border p-2">{item.labTest.name}</td>
              <td className="border p-2">{item.sampleNumber ?? '—'}</td>
              <td className="border p-2">{item.resultValue ?? '—'}{item.isAbnormal ? ' *' : ''}</td>
              <td className="border p-2">{item.resultUnit ?? item.labTest.unit ?? '—'}</td>
              <td className="border p-2">{item.referenceRange ?? item.labTest.referenceRange ?? '—'}</td>
              <td className="border p-2">{t(`laboratory.itemStatus.${item.status}`, item.status)}</td>
              <td className="border p-2">{item.resultNotes ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <footer className="mt-8 border-t pt-4 text-sm">
        <p>{t('print.abnormalMark')}</p>
        <p className="mt-6">{t('print.labApprover')}: ____________________</p>
      </footer>
    </PrintShell>
  );
}
