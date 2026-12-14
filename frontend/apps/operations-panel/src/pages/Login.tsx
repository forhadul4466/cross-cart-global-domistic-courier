import React, { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '@crosscart/auth';
import { Button, Card, Input } from '@crosscart/ui';
import { toast } from '@crosscart/ui';

export default function Login() {
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [needs2fa, setNeeds2fa] = useState(false);
  const [totp, setTotp] = useState('');
  const [loading, setLoading] = useState(false);
  const login = useAuth((s) => s.login);
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as any)?.from?.pathname || '/dashboard';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!phone || !password) {
      toast.error('Please enter phone and password');
      return;
    }
    setLoading(true);
    try {
      await login(phone, password, totp || undefined);
      toast.success('Login successful');
      navigate(from, { replace: true });
    } catch (err: any) {
      const msg = err?.response?.data?.message || 'Login failed';
      if (msg.includes('TWO_FACTOR_REQUIRED')) {
        setNeeds2fa(true);
        toast.info('2FA required', 'Enter the 6-digit code from your authenticator app.');
      } else if (msg.includes('Invalid 2FA')) {
        toast.error(msg);
      } else {
        setNeeds2fa(false);
        setTotp('');
        toast.error(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-muted/50 flex items-center justify-center p-4">
      <Card className="w-full max-w-md">
        <div className="text-center mb-8">
          <img src="/LOGO_TYPE_MAIN.png" alt="Cross Cart" className="mx-auto mb-4 h-10 w-auto" />
          <h1 className="text-2xl font-bold text-foreground">Operations Login</h1>
          <p className="text-sm text-muted-foreground mt-1">Cross Cart Operations Panel</p>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          <Input
            label="Phone Number"
            type="tel"
            placeholder="Enter your phone number"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            required
          />
          <Input
            label="Password"
            type="password"
            placeholder="Enter your password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          {needs2fa && (
            <Input
              label="2FA Code (Authenticator)"
              placeholder="6-digit code"
              value={totp}
              onChange={(e) => setTotp(e.target.value.replace(/\D/g, ''))}
              maxLength={6}
              required
            />
          )}
          <Button type="submit" className="w-full" loading={loading}>
            Sign In
          </Button>
        </form>
      </Card>
    </div>
  );
}
