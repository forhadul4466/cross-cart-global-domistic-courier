import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@crosscart/auth';
import { useSetup, useIsSetupComplete } from '@crosscart/hooks';
import { Button, Card, CardHeader, CardContent, Input, toast } from '@crosscart/ui';
import { normalizeBdPhone } from '@crosscart/utils';

export default function Setup() {
  const navigate = useNavigate();
  const { user, isAuthenticated } = useAuth();
  const { data: setupData, isLoading: setupLoading } = useIsSetupComplete();
  const setup = useSetup();

  const [formData, setFormData] = useState({
    fullName: '',
    phone: '',
    password: '',
    confirmPassword: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);

  // If system is already initialized and user is authenticated, redirect to dashboard
  useEffect(() => {
    if (setupLoading || !setupData?.initialized) return;
    // The account already exists — send the user where they can act on it.
    navigate(isAuthenticated ? '/dashboard' : '/login', { replace: true });
  }, [setupData, setupLoading, isAuthenticated, navigate]);

  const validate = (): boolean => {
    const newErrors: Record<string, string> = {};
    if (!formData.fullName.trim()) newErrors.fullName = 'Full name is required';
    if (!formData.phone.trim()) newErrors.phone = 'Phone number is required';
    else if (!normalizeBdPhone(formData.phone)) newErrors.phone = 'Invalid Bangladesh phone (e.g. +8801700000000 or 01700000000)';
    if (!formData.password) newErrors.password = 'Password is required';
    if (formData.password.length < 6) newErrors.password = 'Password must be at least 6 characters';
    if (formData.password !== formData.confirmPassword) newErrors.confirmPassword = 'Passwords do not match';
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;
    setLoading(true);
    try {
      await setup.mutateAsync({
        fullName: formData.fullName,
        phone: normalizeBdPhone(formData.phone),
        password: formData.password,
      });
      toast({ title: 'System initialized!', description: 'Super admin created successfully. You can now log in.', type: 'success' });
      navigate('/login');
    } catch (err: any) {
      toast({ title: 'Setup failed', description: err.message || 'Failed to initialize system', type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-soft-green flex items-center justify-center p-4">
      <div className="max-w-md w-full">
        {/* Logo / Brand */}
        <div className="text-center mb-8">
          <img src="/LOGO_TYPE_MAIN.png" alt="Cross Cart" className="mx-auto mb-4 h-14 w-auto" />
          <h1 className="text-3xl font-bold text-foreground">Cross Cart</h1>
          <p className="text-muted-foreground mt-2">Local Courier & Logistics</p>
          <p className="text-sm text-warning mt-1 font-medium">First-Time Setup</p>
        </div>

        <Card className="shadow-xl">
          <CardHeader>
            <h2 className="text-xl font-bold text-foreground">Create Super Admin</h2>
            <p className="text-sm text-muted-foreground">Set up the initial system administrator account</p>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              <Input
                label="Full Name"
                type="text"
                placeholder="e.g. Admin User"
                value={formData.fullName}
                onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                error={errors.fullName}
              />
              <Input
                label="Phone Number"
                type="tel"
                placeholder="01712345678 or +8801712345678"
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                error={errors.phone}
              />
              <Input
                label="Password"
                type="password"
                placeholder="Min 6 characters"
                value={formData.password}
                onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                error={errors.password}
              />
              <Input
                label="Confirm Password"
                type="password"
                placeholder="Confirm your password"
                value={formData.confirmPassword}
                onChange={(e) => setFormData({ ...formData, confirmPassword: e.target.value })}
                error={errors.confirmPassword}
              />

              <Button
                type="submit"
                disabled={loading || setup.isPending}
                className="w-full mt-6"
                size="lg"
              >
                {loading || setup.isPending ? 'Initializing...' : 'Initialize System'}
              </Button>
            </form>
          </CardContent>
        </Card>

        <p className="text-center text-xs text-muted-foreground/70 mt-6">
          This will create the first super admin account. Only the super admin can access the admin panel.
        </p>
      </div>
    </div>
  );
}
