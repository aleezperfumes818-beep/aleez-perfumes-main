import React, { useEffect, useState, useCallback } from 'react';
import { useSearchParams, useNavigate, Link } from 'react-router-dom';
import { ShieldCheck, AlertCircle, RefreshCw, ArrowLeft } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { dbService } from '../lib/supabase';
import { Order } from '../types';

export const PhonePeCallbackPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { clearCart } = useCart();

  const [status, setStatus] = useState<'verifying' | 'pending' | 'failed'>('verifying');
  const [message, setMessage] = useState('Confirming your transaction with PhonePe for Business...');

  const merchantOrderId =
    searchParams.get('merchantOrderId') ||
    searchParams.get('orderNumber') ||
    (() => {
      try {
        const raw = sessionStorage.getItem('aleez_pending_phonepe_order');
        return raw ? JSON.parse(raw)?.order_number || '' : '';
      } catch {
        return '';
      }
    })();

  const verifyPayment = useCallback(async () => {
    if (!merchantOrderId) {
      setStatus('failed');
      setMessage('Missing PhonePe transaction reference. Please check your account orders or retry checkout.');
      return;
    }

    setStatus('verifying');
    setMessage('Verifying payment securely with PhonePe for Business...');

    let pendingOrderSnapshot: Order | null = null;
    try {
      const raw = sessionStorage.getItem('aleez_pending_phonepe_order');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.order_number === merchantOrderId) {
          pendingOrderSnapshot = parsed;
        }
      }
    } catch {}

    try {
      const res = await fetch('/api/phonepe/verify-payment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ merchantOrderId, orderNumber: merchantOrderId }),
      });

      const data = await res.json().catch(() => ({}));

      if (res.ok && (data.verified || data.success)) {
        const confirmedOrder: Order = data.order
          ? {
              ...data.order,
              items: data.order.items || data.order.order_items || pendingOrderSnapshot?.items || [],
              payment_method: 'phonepe',
              payment_status: 'paid',
              order_status: 'confirmed',
              phonepe_transaction_id: data.paymentId || data.order.razorpay_payment_id,
            }
          : pendingOrderSnapshot
          ? {
              ...pendingOrderSnapshot,
              payment_method: 'phonepe',
              payment_status: 'paid',
              order_status: 'confirmed',
              phonepe_transaction_id: data.paymentId || `PP_${Date.now()}`,
            }
          : ({
              id: `ord-${Date.now()}`,
              order_number: merchantOrderId,
              payment_method: 'phonepe',
              payment_status: 'paid',
              order_status: 'confirmed',
              items: [],
            } as unknown as Order);

        await dbService.saveOrder(confirmedOrder);
        if (confirmedOrder.items?.length) {
          await dbService.deductStock(
            confirmedOrder.items.map((it) => ({ product_id: it.product_id, quantity: it.quantity }))
          );
        }

        try {
          sessionStorage.removeItem('aleez_pending_phonepe_order');
        } catch {}
        clearCart();
        navigate(`/order-success/${merchantOrderId}`, { state: { order: confirmedOrder }, replace: true });
        return;
      }

      if (data.pending || data.state === 'PENDING') {
        setStatus('pending');
        setMessage(
          data.message || 'Your UPI / card payment is still processing at PhonePe. Tap Check Status below.'
        );
        return;
      }

      setStatus('failed');
      setMessage(
        data.message || 'PhonePe payment could not be completed. Your bag items have been preserved.'
      );
    } catch (err) {
      // Offline / Vite-only simulation fallback ONLY in local dev mode when backend is unreachable
      if (import.meta.env.DEV && searchParams.get('mock') === 'true' && pendingOrderSnapshot) {
        const simOrder: Order = {
          ...pendingOrderSnapshot,
          payment_method: 'phonepe',
          payment_status: 'paid',
          order_status: 'confirmed',
          phonepe_transaction_id: `PP_SIM_${Date.now()}`,
          razorpay_payment_id: `PP_SIM_${Date.now()}`,
        };
        await dbService.saveOrder(simOrder);
        if (simOrder.items?.length) {
          await dbService.deductStock(
            simOrder.items.map((it) => ({ product_id: it.product_id, quantity: it.quantity }))
          );
        }
        try {
          sessionStorage.removeItem('aleez_pending_phonepe_order');
        } catch {}
        clearCart();
        navigate(`/order-success/${merchantOrderId}`, { state: { order: simOrder }, replace: true });
        return;
      }

      setStatus('failed');
      setMessage('Could not verify payment status with the server. Please check again or contact support.');
    }
  }, [clearCart, merchantOrderId, navigate, searchParams]);

  useEffect(() => {
    verifyPayment();
  }, [verifyPayment]);

  return (
    <div className="min-h-[65vh] flex items-center justify-center px-4 py-16 bg-white text-black">
      <div className="max-w-md w-full bg-white border border-neutral-200 rounded-2xl p-8 text-center space-y-6 shadow-sm">
        {status === 'verifying' && (
          <>
            <div className="w-12 h-12 border-2 border-black border-t-transparent rounded-full animate-spin mx-auto" />
            <div className="space-y-2">
              <p className="text-[11px] uppercase tracking-[0.22em] text-neutral-500 font-semibold">
                PhonePe for Business
              </p>
              <h1 className="font-serif text-2xl text-black">Verifying Payment</h1>
              <p className="text-xs text-neutral-600 leading-relaxed">{message}</p>
            </div>
          </>
        )}

        {status === 'pending' && (
          <>
            <div className="w-14 h-14 bg-amber-50 border border-amber-200 text-amber-700 rounded-full flex items-center justify-center mx-auto">
              <ShieldCheck className="w-7 h-7" />
            </div>
            <div className="space-y-2">
              <h1 className="font-serif text-2xl text-black">Payment Processing</h1>
              <p className="text-xs text-neutral-600 leading-relaxed">{message}</p>
              {merchantOrderId && (
                <p className="text-[11px] font-mono text-neutral-500">Ref: {merchantOrderId}</p>
              )}
            </div>
            <button
              type="button"
              onClick={verifyPayment}
              className="w-full py-3.5 bg-black hover:bg-neutral-800 text-white text-xs uppercase tracking-[0.18em] font-semibold rounded-sm inline-flex items-center justify-center gap-2"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Check Status Again</span>
            </button>
          </>
        )}

        {status === 'failed' && (
          <>
            <div className="w-14 h-14 bg-red-50 border border-red-200 text-red-600 rounded-full flex items-center justify-center mx-auto">
              <AlertCircle className="w-7 h-7" />
            </div>
            <div className="space-y-2">
              <h1 className="font-serif text-2xl text-black">Payment Not Completed</h1>
              <p className="text-xs text-neutral-600 leading-relaxed">{message}</p>
              {merchantOrderId && (
                <p className="text-[11px] font-mono text-neutral-500">Order Ref: {merchantOrderId}</p>
              )}
            </div>
            <div className="space-y-2.5 pt-2">
              <button
                type="button"
                onClick={verifyPayment}
                className="w-full py-3 bg-neutral-100 hover:bg-neutral-200 text-black text-xs uppercase tracking-wider font-semibold rounded-sm inline-flex items-center justify-center gap-2"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Re-Check Payment Status</span>
              </button>
              <Link
                to="/checkout"
                className="w-full py-3.5 bg-black hover:bg-neutral-800 text-white text-xs uppercase tracking-[0.18em] font-semibold rounded-sm inline-flex items-center justify-center gap-2"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Return to Checkout</span>
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
