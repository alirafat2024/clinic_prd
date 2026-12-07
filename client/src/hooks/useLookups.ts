import { useQuery } from '@tanstack/react-query';
import type { PaginatedResult } from '@clinic/shared';
import { apiGet } from '../lib/api';

export interface DoctorOption {
  id: string;
  fullName: string;
  roleName: string;
  roleLabel: string;
}

export interface PatientOption {
  id: string;
  mrn: string;
  firstName: string;
  lastName: string;
  phone: string | null;
}

/** Assignable doctors for scheduling/queue screens. */
export function useDoctors(enabled = true) {
  return useQuery({
    queryKey: ['staff', 'doctors'],
    enabled,
    staleTime: 5 * 60_000,
    queryFn: () => apiGet<DoctorOption[]>('/staff/doctors'),
  });
}

/** Debounced patient lookup for selectors. */
export function usePatientSearch(term: string, enabled = true) {
  const search = term.trim();
  return useQuery({
    queryKey: ['patients', 'lookup', search],
    enabled: enabled && search.length >= 2,
    queryFn: () =>
      apiGet<PaginatedResult<PatientOption>>('/patients', {
        params: { search, page: 1, pageSize: 10 },
      }),
  });
}
