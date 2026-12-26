'use client';

import { Jewel } from '@/components/Pearl';
import { useEffect, useRef, useState } from 'react';

declare global {
  interface Window {
    Razorpay: any;
  }
}

interface RazorpayCheckoutProps {
  plan: string;
  amount: number;
  coupon?: string;
  customer?:{name:string;email:string};
  onSuccess: (result: {
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature: string;
    plan: string;
  }) => void;
  onError: (msg: string) => void;
  onClose: () => void;
}

/**
 * Razorpay checkout integration (US-019).
 * Loads the Razorpay SDK script, creates an order via the backend,
 * opens the checkout popup, and calls confirm-payment on success.
 */
export function RazorpayCheckout({ plan, amount, coupon, customer, onSuccess, onError, onClose }: RazorpayCheckoutProps) {
  const [loading, setLoading] = useState(true);
  const stopped = useRef(false);
  const checkoutRef = useRef<{ close: () => void } | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    let disposed = false;
    const inactive = () => disposed || stopped.current;
    const init = async () => {
      // Load Razorpay SDK from CDN if not already present
      if (!window.Razorpay) {
        await new Promise<void>((resolve, reject) => {
          const script = document.createElement('script');
          script.src = 'https://checkout.razorpay.com/v1/checkout.js';
          script.async = true;
          script.onload = () => resolve();
          script.onerror = () =>
            reject(new Error('Failed to load Razorpay checkout. Check your connection.'));
          document.body.appendChild(script);
        });
      }

      // Get session token
      const { data } = await (
        await import('@/lib/supabase')
      ).supabase.auth.getSession();
      const token = data.session?.access_token;
      if (inactive()) return;
      if (!token) {
        onError('Please log in to continue.');
        onClose();
        setLoading(false);
        return;
      }

      const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

      // Create order on backend
      const orderRes = await fetch(`${apiUrl}/billing/checkout`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ plan, coupon, reviewed:amount }),
      });
      if (inactive()) return;
      if (!orderRes.ok) {
        const err = await orderRes.json().catch(() => ({}));
        onError(err.message || err.error || 'Failed to create checkout order');
        onClose();
        setLoading(false);
        return;
      }
      const order = await orderRes.json();
      if (inactive()) return;
      if(order.plan!==plan || order.amount!==amount || order.currency!=='INR') {
        throw new Error('Order changed');
      }

      const options = {
        key: order.key,
        amount: order.amount, // in paise
        currency: order.currency,
        name: 'KALYA',
        description: `${plan.charAt(0).toUpperCase() + plan.slice(1)} plan — 30 days`,
        order_id: order.orderId,
        handler: (response: any) => {
          if (inactive()) return;
          stopped.current = true;
          setLoading(true);
          onSuccess({
            razorpay_order_id: response.razorpay_order_id,
            razorpay_payment_id: response.razorpay_payment_id,
            razorpay_signature: response.razorpay_signature,
            plan,
          });
        },
        prefill: {name:customer?.name,email:customer?.email},
        theme: {
          color: '#6A2035',
        },
        modal: {
          ondismiss: () => {
            if (inactive()) return;
            stopped.current = true;
            onClose();
          },
        },
      };

      const rzp = new window.Razorpay(options);
      checkoutRef.current = rzp;
      rzp.on('payment.failed', (response: any) => {
        if (inactive()) return;
        onError(response.error?.description || 'Payment failed. Please try again.');
      });
      rzp.open();
      setLoading(false);
    };

    init().catch((e: any) => {
      if (inactive()) return;
      onError('Checkout interrupted. Check payment history before retrying.');
      onClose();
      setLoading(false);
    });

    return () => {
      disposed = true;
      if (checkoutRef.current && typeof checkoutRef.current.close === 'function') {
        try {
          checkoutRef.current.close();
        } catch {
          // ignore
        }
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan, amount, coupon, customer]);

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0,0,0,0.5)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1000,
        padding: '16px',
      }}
    >
      <div
        style={{
          background: 'var(--panel)',
          borderRadius: '20px',
          padding: '32px',
          maxWidth: '400px',
          width: '100%',
          textAlign: 'center',
        }}
      >
        <div style={{ display:'flex', justifyContent:'center', marginBottom: '12px' }}><Jewel art="crown"/></div>
        <h3 style={{ fontFamily: 'var(--font-display)', margin: '0 0 8px' }}>
          {stopped.current ? 'Checking payment…' : loading ? 'Starting checkout…' : 'Opening payment window…'}
        </h3>
        <p style={{ color: 'var(--text-secondary)', fontSize: '14px', margin: '0 0 20px' }}>
          The Razorpay payment window will open. If it doesn&apos;t appear, check your pop-up settings.
        </p>
        <button
          onClick={()=>{if(!stopped.current){stopped.current=true;onClose();}}}
          disabled={stopped.current}
          style={{
            background: 'var(--canvas)',
            color: 'var(--text-secondary)',
            border: '1px solid var(--border)',
            padding: '10px 20px',
            borderRadius: '999px',
            fontSize: '14px',
            cursor: stopped.current ? 'default' : 'pointer',
            opacity: stopped.current ? 0.6 : 1,
          }}
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
