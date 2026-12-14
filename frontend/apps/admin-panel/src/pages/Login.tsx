import { useAuth } from '@crosscart/auth';
import { useIsSetupComplete } from '@crosscart/hooks';
import { Button, Card, Input, toast } from '@crosscart/ui';
import { normalizeBdPhone } from '@crosscart/utils';
import React, { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

export default function Login() {
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [needs2fa, setNeeds2fa] = useState(false);
  const [totp, setTotp] = useState('');
  const [loading, setLoading] = useState(false);
  const { isAuthenticated, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { data: setupData, isLoading: setupLoading } = useIsSetupComplete();

  const from = (location.state as any)?.from?.pathname || '/dashboard';

  // Redirect to setup if system not initialized
  useEffect(() => {
    if (!setupLoading && setupData && !setupData.initialized) {
      navigate('/setup', { replace: true });
    }
  }, [setupData, setupLoading, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!phone || !password) {
      toast({ title: 'Login failed', description: 'Please enter phone and password', type: 'error' });
      return;
    }
    setLoading(true);
    try {
      await login(normalizeBdPhone(phone) || phone.trim(), password, totp || undefined);
      toast({ title: 'Login successful', type: 'success' });
      navigate(from, { replace: true });
    } catch (err: any) {
      const msg = err?.message || err?.response?.data?.message || 'Invalid credentials';
      if (msg.includes('TWO_FACTOR_REQUIRED')) {
        setNeeds2fa(true);
        toast({ title: '2FA required', description: 'Enter the 6-digit code from your authenticator app.', type: 'info' });
      } else if (msg.includes('Invalid 2FA')) {
        toast({ title: 'Login failed', description: msg, type: 'error' });
      } else {
        setNeeds2fa(false);
        setTotp('');
        toast({ title: 'Login failed', description: msg, type: 'error' });
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-muted flex items-center justify-center p-4">
      <Card className="w-full max-w-md">
        <div className="text-center mb-8">
          <img src="/LOGO_TYPE_MAIN.png" alt="Cross Cart" className="mx-auto mb-4 h-10 w-auto" />
          <h1 className="text-2xl font-bold text-foreground">Admin Login</h1>
          <p className="text-sm text-muted-foreground mt-1">Cross Cart Admin Panel</p>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          <Input
            label="Phone Number"
            type="tel"
            placeholder="Enter your phone number"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
          <Input
            label="Password"
            type="password"
            placeholder="Enter your password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {needs2fa && (
            <Input
              label="2FA Code (Authenticator)"
              placeholder="6-digit code"
              value={totp}
              onChange={(e) => setTotp(e.target.value.replace(/\D/g, ''))}
              maxLength={6}
            />
          )}
          <Button type="submit" className="w-full" isLoading={loading}>
            Sign In
          </Button>
        </form>
      </Card>
    </div>
  );
}
