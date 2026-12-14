import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCreateTicket } from '@crosscart/hooks';
import { Button, Card, CardHeader, CardContent, Input, Select, PageHeader, Breadcrumbs } from '@crosscart/ui';
import { toast } from '@crosscart/ui';

const categories = [
  { value: 'DELIVERY', label: 'Delivery Issue' },
  { value: 'PAYMENT', label: 'Payment Issue' },
  { value: 'ACCOUNT', label: 'Account Issue' },
  { value: 'REFUND', label: 'Refund Request' },
  { value: 'COMPLAINT', label: 'Complaint' },
  { value: 'OTHER', label: 'Other' },
];

const priorities = [
  { value: 'LOW', label: 'Low' },
  { value: 'MEDIUM', label: 'Medium' },
  { value: 'HIGH', label: 'High' },
  { value: 'URGENT', label: 'Urgent' },
];

export default function CreateTicket() {
  const navigate = useNavigate();
  const createTicket = useCreateTicket();
  const [form, setForm] = useState({
    customerPhone: '',
    subject: '',
    category: 'DELIVERY',
    priority: 'MEDIUM',
    description: '',
  });
  const [loading, setLoading] = useState(false);

  const handleChange = (field: string, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.customerPhone || !form.subject || !form.description) {
      toast.error('Please fill in all required fields');
      return;
    }
    setLoading(true);
    try {
      await createTicket.mutateAsync(form);
      toast.success('Ticket created successfully');
      navigate('/tickets');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to create ticket');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <Breadcrumbs
        items={[
          { label: 'Tickets', to: '/tickets' },
          { label: 'Create Ticket', to: '/tickets/create' },
        ]}
      />

      <PageHeader
        title="Create Support Ticket"
        subtitle="Create a new support ticket for a customer"
      />

      <Card>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Input
                label="Customer Phone *"
                type="tel"
                placeholder="01xxxxxxxxx"
                value={form.customerPhone}
                onChange={(e) => handleChange('customerPhone', e.target.value)}
                required
              />
              <Select
                label="Category *"
                options={categories}
                value={form.category}
                onChange={(e) => handleChange('category', e.target.value)}
              />
            </div>

            <Input
              label="Subject *"
              placeholder="Brief description of the issue"
              value={form.subject}
              onChange={(e) => handleChange('subject', e.target.value)}
              required
            />

            <Select
              label="Priority"
              options={priorities}
              value={form.priority}
              onChange={(e) => handleChange('priority', e.target.value)}
            />

            <div>
              <label className="block text-sm font-medium text-foreground mb-1">Description *</label>
              <textarea
                className="w-full rounded-lg border border-border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring focus:border-primary min-h-[150px]"
                placeholder="Provide detailed description of the issue..."
                value={form.description}
                onChange={(e) => handleChange('description', e.target.value)}
                required
              />
            </div>

            <div className="flex gap-3 pt-2">
              <Button type="submit" variant="primary" loading={loading}>
                Create Ticket
              </Button>
              <Button type="button" variant="outline" onClick={() => navigate('/tickets')}>
                Cancel
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
