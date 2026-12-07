import { useEffect, useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  MEDICINE_FORMS,
  medicineCreateSchema,
  type MedicineCreateInput,
} from '@clinic/shared';
import { Badge, Button, Field, Input, Modal, Select } from '../ui';
import { useLanguage } from '../../context/LanguageContext';
import { useToast } from '../../context/ToastContext';
import { apiGet, apiPatch, apiPost, getErrorMessage } from '../../lib/api';

interface CategoryOption {
  id: string;
  name: string;
}

const EMPTY_VALUES: MedicineCreateInput = {
  code: '',
  genericName: '',
  brandName: undefined,
  categoryId: undefined,
  form: 'TABLET',
  strength: undefined,
  purchaseUnit: 'box',
  saleUnit: 'unit',
  conversionFactor: 1,
  purchasePrice: 0,
  salePrice: 0,
  minStockLevel: 0,
  isActive: true,
};

export interface MedicineFormTarget {
  id: string;
  code: string;
  genericName: string;
  brandName: string | null;
  categoryId: string | null;
  form: MedicineCreateInput['form'];
  strength: string | null;
  purchaseUnit: string;
  saleUnit: string;
  conversionFactor: number;
  purchasePrice: string;
  salePrice: string;
  minStockLevel: number;
  isActive: boolean;
}

export function MedicineFormModal({
  open,
  onClose,
  medicine,
}: {
  open: boolean;
  onClose: () => void;
  medicine?: MedicineFormTarget | null;
}) {
  const { t } = useLanguage();
  const toast = useToast();
  const queryClient = useQueryClient();
  const isEdit = Boolean(medicine);

  const { data: categories } = useQuery({
    queryKey: ['pharmacy', 'categories'],
    enabled: open,
    staleTime: 5 * 60_000,
    queryFn: () => apiGet<CategoryOption[]>('/pharmacy/categories'),
  });

  const defaults = useMemo<MedicineCreateInput>(() => {
    if (!medicine) return EMPTY_VALUES;
    return {
      code: medicine.code,
      genericName: medicine.genericName,
      brandName: medicine.brandName ?? undefined,
      categoryId: medicine.categoryId ?? undefined,
      form: medicine.form,
      strength: medicine.strength ?? undefined,
      purchaseUnit: medicine.purchaseUnit,
      saleUnit: medicine.saleUnit,
      conversionFactor: medicine.conversionFactor,
      purchasePrice: Number(medicine.purchasePrice),
      salePrice: Number(medicine.salePrice),
      minStockLevel: medicine.minStockLevel,
      isActive: medicine.isActive,
    };
  }, [medicine]);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<MedicineCreateInput>({
    resolver: zodResolver(medicineCreateSchema),
    defaultValues: defaults,
  });

  useEffect(() => {
    if (open) reset(defaults);
  }, [open, defaults, reset]);

  const mutation = useMutation({
    mutationFn: (values: MedicineCreateInput) =>
      medicine ? apiPatch(`/pharmacy/medicines/${medicine.id}`, values) : apiPost('/pharmacy/medicines', values),
    onSuccess: () => {
      toast.success(isEdit ? t('medicines.updated') : t('medicines.created'));
      queryClient.invalidateQueries({ queryKey: ['pharmacy'] });
      onClose();
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  function handleClose() {
    if (mutation.isPending) return;
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title={isEdit ? t('medicines.edit') : t('medicines.new')}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={handleClose} disabled={mutation.isPending}>
            {t('action.cancel')}
          </Button>
          <Button type="submit" form="medicine-form" loading={mutation.isPending}>
            {t('action.save')}
          </Button>
        </>
      }
    >
      <form
        id="medicine-form"
        onSubmit={handleSubmit((values) => mutation.mutate(values))}
        className="grid grid-cols-1 gap-4 sm:grid-cols-2"
        noValidate
      >
        <Field label={t('medicines.code')} htmlFor="code" error={errors.code?.message} required>
          <Input id="code" invalid={Boolean(errors.code)} {...register('code')} />
        </Field>
        <Field label={t('medicines.category')} htmlFor="categoryId">
          <Select id="categoryId" {...register('categoryId')}>
            <option value="">{t('common.all')}</option>
            {categories?.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('medicines.genericName')} htmlFor="genericName" error={errors.genericName?.message} required>
          <Input id="genericName" invalid={Boolean(errors.genericName)} {...register('genericName')} />
        </Field>
        <Field label={t('medicines.brandName')} htmlFor="brandName">
          <Input id="brandName" {...register('brandName')} />
        </Field>
        <Field label={t('medicines.form')} htmlFor="form">
          <Select id="form" {...register('form')}>
            {MEDICINE_FORMS.map((form) => (
              <option key={form} value={form}>
                {t(`medicines.form.${form}`)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('medicines.strength')} htmlFor="strength">
          <Input id="strength" placeholder="500 mg" {...register('strength')} />
        </Field>
        <Field label={t('medicines.purchasePrice')} htmlFor="purchasePrice" error={errors.purchasePrice?.message} required>
          <Input id="purchasePrice" type="number" step="0.01" min={0} invalid={Boolean(errors.purchasePrice)} {...register('purchasePrice')} />
        </Field>
        <Field label={t('medicines.salePrice')} htmlFor="salePrice" error={errors.salePrice?.message} required>
          <Input id="salePrice" type="number" step="0.01" min={0} invalid={Boolean(errors.salePrice)} {...register('salePrice')} />
        </Field>
        <Field label={t('medicines.purchaseUnit')} htmlFor="purchaseUnit">
          <Input id="purchaseUnit" {...register('purchaseUnit')} />
        </Field>
        <Field label={t('medicines.saleUnit')} htmlFor="saleUnit">
          <Input id="saleUnit" {...register('saleUnit')} />
        </Field>
        <Field label={t('medicines.conversionFactor')} htmlFor="conversionFactor">
          <Input id="conversionFactor" type="number" min={1} {...register('conversionFactor')} />
        </Field>
        <Field label={t('medicines.minStockLevel')} htmlFor="minStockLevel">
          <Input id="minStockLevel" type="number" min={0} {...register('minStockLevel')} />
        </Field>
        <Field label={t('medicines.isActive')} htmlFor="isActive" className="sm:col-span-2">
          <label className="flex items-center gap-2 text-sm text-slate-600">
            <input id="isActive" type="checkbox" className="h-4 w-4 rounded border-slate-300" {...register('isActive')} />
            <Badge tone="brand">{t('medicines.isActive')}</Badge>
          </label>
        </Field>
      </form>
    </Modal>
  );
}
