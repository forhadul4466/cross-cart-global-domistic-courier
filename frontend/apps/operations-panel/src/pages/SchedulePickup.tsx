import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm, FormProvider, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useCreatePickup, useMerchantLookup, useMerchants, useCurrentUser } from '@crosscart/hooks';
import { Button, Card, CardHeader, CardContent, PageHeader, FormInput, FormSelect, FormTextarea, RecipientAddressInput, toast } from '@crosscart/ui';
import type { RecipientAddressSelection } from '@crosscart/ui';
import { UserRole } from '@crosscart/types';

const pickupSchema = z.object({
  merchantId: z.string().min(1, 'Merchant is required'),
  address: z.string().min(1, 'Pickup address is required'),
  city: z.string().min(1, 'City is required'),
  district: z.string().min(1, 'District is required'),
  scheduledDate: z.string().min(1, 'Date is required'),
  scheduledTime: z.string().min(1, 'Time is required'),
  parcelCount: z.coerce.number().min(1, 'At least 1 parcel'),
  notes: z.string().optional(),
  contactName: z.string().min(1, 'Contact name is required'),
  contactPhone: z.string().min(11, 'Valid phone number required'),
});

type PickupFormData = z.infer<typeof pickupSchema>;

export default function SchedulePickup() {
  const navigate = useNavigate();
  const createPickup = useCreatePickup();
  const user = useCurrentUser();
  const isAdmin = user?.role === UserRole.SUPER_ADMIN || user?.role === UserRole.ADMIN;
  // Admins can already read the full merchant list; hub roles use the
  // lightweight lookup endpoint (they are not allowed to list merchants).
  const adminMerchants = useMerchants({ limit: 100 }, { enabled: isAdmin });
  const lookupMerchants = useMerchantLookup({ limit: 100 }, { enabled: !isAdmin });
  const merchantsData = isAdmin ? adminMerchants.data : lookupMerchants.data;
  const merchantsLoading = isAdmin ? adminMerchants.isLoading : lookupMerchants.isLoading;
  const [addressSelection, setAddressSelection] = useState<RecipientAddressSelection | null>(null);

  const methods = useForm<PickupFormData>({
    resolver: zodResolver(pickupSchema) as any,
    defaultValues: { parcelCount: 1 },
  });

  const onSubmit = async (data: PickupFormData) => {
    const pickupDate = new Date(`${data.scheduledDate}T${data.scheduledTime || '00:00'}:00`);
    if (Number.isNaN(pickupDate.getTime())) {
      toast.error('Please choose a valid pickup date and time');
      return;
    }

    try {
      // The API accepts `pickupDate` / `pickupTimeSlot` / `totalParcels` /
      // `instructions`; the form uses friendlier field names.
      await createPickup.mutateAsync({
        merchantId: data.merchantId,
        pickupDate: pickupDate.toISOString(),
        pickupTimeSlot: data.scheduledTime,
        totalParcels: data.parcelCount,
        address: data.address,
        city: data.city,
        district: data.district,
        senderName: data.contactName,
        senderPhone: data.contactPhone,
        instructions: data.notes,
        postalCode: addressSelection?.postalCode,
        deliveryArea: addressSelection ?? undefined,
      });
      toast.success('Pickup scheduled successfully');
      navigate('/pickups');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to schedule pickup');
    }
  };

  const merchantOptions = (merchantsData?.data ?? [])
    .filter((m: any) => m.isActive !== false)
    .map((m: any) => ({
      value: m.id,
      label: `${m.companyName}${m.phone ? ` (${m.phone})` : ''}`,
    }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Schedule Pickup"
        subtitle="Create a new pickup request"
        onBack={() => navigate('/pickups')}
      />

      <FormProvider {...methods}>
        <form onSubmit={methods.handleSubmit(onSubmit)} className="space-y-6">
          <Card>
            <CardHeader>
              <h3 className="text-lg font-semibold text-foreground">Merchant Information</h3>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <FormSelect
                    name="merchantId"
                    label="Merchant"
                    required
                    options={merchantOptions}
                    placeholder={merchantsLoading ? 'Loading merchants...' : 'Select merchant...'}
                  />
                  {!merchantsLoading && merchantOptions.length === 0 && (
                    <p className="mt-1 text-xs text-amber-600">
                      No active merchants found. Register/verify a merchant first.
                    </p>
                  )}
                </div>
                <FormInput name="contactName" label="Contact Name" required placeholder="Contact person name" />
                <FormInput name="contactPhone" label="Contact Phone" required placeholder="01XXXXXXXXX" />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <h3 className="text-lg font-semibold text-foreground">Pickup Location</h3>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="md:col-span-2">
                  <Controller
                    control={methods.control}
                    name="address"
                    render={({ field, fieldState }) => (
                      <RecipientAddressInput
                        label="Pickup Address"
                        required
                        value={field.value || ''}
                        onValueChange={field.onChange}
                        selection={addressSelection}
                        onSelectionChange={(selection) => {
                          setAddressSelection(selection);
                          if (!selection) return;
                          const city = selection.thanaName ?? selection.upazilaName ?? selection.areaName;
                          const district = selection.districtName ?? selection.thanaName ?? selection.upazilaName ?? selection.areaName;
                          if (city) methods.setValue('city', city, { shouldValidate: true });
                          if (district) methods.setValue('district', district, { shouldValidate: true });
                        }}
                        error={fieldState.error?.message}
                        helperText="Type the full pickup address. We will detect the city, thana, area and postal code for you."
                      />
                    )}
                  />
                </div>
                <FormInput name="city" label="City" required placeholder="e.g. Dhaka" />
                <FormInput name="district" label="District" required placeholder="e.g. Dhaka" />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <h3 className="text-lg font-semibold text-foreground">Schedule & Parcels</h3>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <FormInput name="scheduledDate" label="Scheduled Date" required type="date" />
                <FormInput name="scheduledTime" label="Scheduled Time" required type="time" />
                <FormInput name="parcelCount" label="Number of Parcels" required type="number" min={1} />
                <div className="md:col-span-2">
                  <FormTextarea name="notes" label="Notes" placeholder="Special instructions (optional)" />
                </div>
              </div>
            </CardContent>
          </Card>

          <div className="flex justify-end gap-3">
            <Button variant="outline" type="button" onClick={() => navigate('/pickups')}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" loading={createPickup.isPending}>
              Schedule Pickup
            </Button>
          </div>
        </form>
      </FormProvider>
    </div>
  );
}
