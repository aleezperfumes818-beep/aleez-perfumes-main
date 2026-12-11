import React, { useState, useEffect } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import {
  ShoppingBag,
  Search,
  Filter,
  Eye,
  CheckCircle,
  Clock,
  Truck,
  XCircle,
  MessageCircle,
  ShieldCheck,
  X,
  ExternalLink,
  Download,
  Lock,
  Printer,
  Star,
} from 'lucide-react';
import { dbService } from '../lib/supabase';
import { Order, OrderStatus } from '../types';
import { useSettings } from '../context/SettingsContext';
import { shippingService } from '../lib/shippingService';
import { whatsappService, WhatsAppTrigger } from '../lib/whatsappService';

export const AdminOrders: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [orderNoteDraft, setOrderNoteDraft] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  const { formatPrice, settings } = useSettings();
  const [dispatchingId, setDispatchingId] = useState<string | null>(null);

  const handleDispatchShiprocket = async (order: Order) => {
    setDispatchingId(order.id);
    try {
      const res = await shippingService.createShiprocketShipment(order, {
        email: settings.shiprocket_email,
        password: settings.shiprocket_password,
        pickupLocation: settings.shiprocket_pickup_location,
      });

      if (res.success && res.awb_code) {
        const updated: Order = {
          ...order,
          order_status: 'shipped',
          awb_code: res.awb_code,
          courier_name: res.courier_name || 'Delhivery Surface',
          tracking_url: res.tracking_url || `https://shiprocket.co/tracking/${res.awb_code}`,
          shiprocket_order_id: res.order_id,
          shiprocket_shipment_id: res.shipment_id,
        };

        await dbService.saveOrder(updated);
        setOrders((prev) => prev.map((o) => (o.id === order.id ? updated : o)));
        if (selectedOrder?.id === order.id) {
          setSelectedOrder(updated);
        }
      }
    } catch (err) {
      console.error('Dispatch error:', err);
    } finally {
      setDispatchingId(null);
    }
  };

  const exportToCSV = () => {
    if (orders.length === 0) return;
    const headers = [
      'Order Number',
      'Date',
      'Customer Name',
      'Email',
      'Phone',
      'Address',
      'City',
      'State',
      'Pincode',
      'Subtotal',
      'Shipping Charge',
      'Total Amount',
      'Payment Status',
      'Order Status',
    ];

    const rows = orders.map((o) => [
      o.order_number,
      new Date(o.created_at).toLocaleDateString('en-IN'),
      `"${(o.customer_name || '').replace(/"/g, '""')}"`,
      o.customer_email || '',
      `'${o.customer_phone || ''}`,
      `"${(o.shipping_address || '').replace(/"/g, '""')}"`,
      `"${(o.shipping_city || '').replace(/"/g, '""')}"`,
      `"${(o.shipping_state || '').replace(/"/g, '""')}"`,
      o.shipping_pincode || '',
      o.subtotal,
      o.shipping_charge,
      o.total_amount,
      o.payment_status,
      o.order_status,
    ]);

    const csvContent =
      'data:text/csv;charset=utf-8,' +
      [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `aleez_orders_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const loadOrders = async () => {
    try {
      const allOrders = await dbService.getOrders();
      setOrders(allOrders);

      // If ?order=ALZ-xxx in query
      const urlOrder = searchParams.get('order');
      if (urlOrder) {
        const found = allOrders.find((o) => o.order_number === urlOrder);
        if (found) {
          setSelectedOrder(found);
          setOrderNoteDraft(found.notes || '');
        }
      }
    } catch (err) {
      console.error('Error fetching admin orders:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOrders();
  }, [searchParams]);

  const handleStatusChange = async (orderId: string, newStatus: OrderStatus) => {
    try {
      const updated = await dbService.updateOrderStatus(orderId, newStatus);
      setOrders((prev) => prev.map((o) => (o.id === orderId ? updated : o)));
      if (selectedOrder?.id === orderId) {
        setSelectedOrder(updated);
      }

      // Automated WhatsApp dispatch on delivery, dispatch or cancellation
      const target = orders.find((o) => o.id === orderId) || updated;
      if (target && target.customer_phone) {
        let trigger: WhatsAppTrigger | null = null;
        if (newStatus === 'delivered') trigger = 'ORDER_DELIVERED';
        else if (newStatus === 'cancelled') trigger = 'ORDER_CANCELLED';
        else if (newStatus === 'shipped') trigger = 'ORDER_SHIPPED';

        if (trigger) {
          whatsappService.sendAutomatedMessage(trigger, {
            customerName: target.customer_name,
            customerPhone: target.customer_phone,
            orderNumber: target.order_number,
            totalAmount: target.total_amount,
            courierName: target.courier_name,
            awbCode: target.awb_code,
            trackingUrl: target.tracking_url,
            items: target.items,
          });
        }
      }
    } catch (err) {
      console.error('Failed to update order status:', err);
    }
  };

  const filteredOrders = orders.filter((o) => {
    if (statusFilter !== 'all' && o.order_status !== statusFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        o.order_number.toLowerCase().includes(q) ||
        o.customer_name.toLowerCase().includes(q) ||
        o.customer_phone.includes(q) ||
        o.customer_email.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const getStatusBadge = (status: OrderStatus) => {
    switch (status) {
      case 'confirmed':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200';
      case 'processing':
        return 'bg-blue-50 text-blue-700 border-blue-200';
      case 'shipped':
        return 'bg-purple-50 text-purple-700 border-purple-200';
      case 'delivered':
        return 'bg-green-50 text-green-700 border-green-200';
      case 'cancelled':
        return 'bg-red-50 text-red-700 border-red-200';
      default:
        return 'bg-amber-50 text-amber-800 border-amber-200';
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-luxury-border gap-4">
        <div>
          <span className="text-xs uppercase tracking-[0.25em] text-luxury-gold font-medium">
            Fulfillment
          </span>
          <h1 className="font-serif text-2xl sm:text-3xl text-luxury-dark mt-1">
            Order Fulfillment
          </h1>
          <p className="text-xs text-stone-500 font-light mt-0.5">
            Monitor client orders, inspect purchased items, and update delivery dispatch coordinates.
          </p>
        </div>

        <button
          onClick={exportToCSV}
          disabled={orders.length === 0}
          type="button"
          className="px-4 py-2.5 rounded-lg border border-luxury-border hover:border-luxury-gold bg-white hover:bg-stone-50 text-luxury-dark text-xs uppercase tracking-wider font-semibold transition-all flex items-center space-x-2 shadow-xs disabled:opacity-50"
        >
          <Download className="w-4 h-4 text-luxury-gold" />
          <span>Export CSV ({orders.length})</span>
        </button>
      </div>

      {/* Quick Status Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {[
          { id: 'all', label: 'All Orders', count: orders.length },
          { id: 'pending', label: 'Pending', count: orders.filter((o) => o.order_status === 'pending').length },
          { id: 'confirmed', label: 'Confirmed', count: orders.filter((o) => o.order_status === 'confirmed').length },
          { id: 'processing', label: 'Processing', count: orders.filter((o) => o.order_status === 'processing').length },
          { id: 'shipped', label: 'Shipped', count: orders.filter((o) => o.order_status === 'shipped').length },
          { id: 'delivered', label: 'Delivered', count: orders.filter((o) => o.order_status === 'delivered').length },
        ].map((st) => (
          <button
            key={st.id}
            type="button"
            onClick={() => setStatusFilter(st.id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors flex items-center space-x-1.5 border ${
              statusFilter === st.id
                ? 'bg-black text-white border-black'
                : 'bg-white text-stone-600 border-luxury-border hover:border-black'
            }`}
          >
            <span>{st.label}</span>
            <span className={`text-[10px] px-1.5 rounded-full font-mono ${statusFilter === st.id ? 'bg-white/20 text-white' : 'bg-stone-100 text-stone-700'}`}>
              {st.count}
            </span>
          </button>
        ))}
      </div>

      {/* Filter and Search */}
      <div className="flex flex-col sm:flex-row gap-3 items-center justify-between bg-white p-4 rounded-xl border border-luxury-border shadow-sm">
        <div className="relative flex-1 w-full">
          <Search className="w-4 h-4 text-stone-400 absolute left-3 top-3" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by order #, client name, phone, or email..."
            className="w-full bg-stone-50 border border-luxury-border focus:border-luxury-gold rounded pl-9 pr-3 py-2 text-xs text-luxury-dark focus:outline-none"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="bg-stone-50 border border-luxury-border text-luxury-dark text-xs rounded px-3 py-2 focus:outline-none focus:border-luxury-gold w-full sm:w-auto"
        >
          <option value="all">All Order Statuses</option>
          <option value="pending">Pending</option>
          <option value="confirmed">Confirmed</option>
          <option value="processing">Processing</option>
          <option value="shipped">Shipped</option>
          <option value="delivered">Delivered</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </div>

      {/* Orders Table */}
      <div className="bg-white border border-luxury-border rounded-xl overflow-hidden shadow-sm">
        {loading ? (
          <div className="py-20 text-center">
            <div className="w-8 h-8 border-2 border-luxury-gold border-t-transparent rounded-full animate-spin mx-auto" />
          </div>
        ) : filteredOrders.length === 0 ? (
          <div className="py-16 text-center space-y-3">
            <ShoppingBag className="w-10 h-10 text-luxury-gold mx-auto opacity-70" />
            <p className="font-serif text-lg text-luxury-dark">No orders match criteria</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-stone-50 border-b border-luxury-border text-stone-500 uppercase tracking-wider text-[10px]">
                <tr>
                  <th className="py-3 px-4">Order ID & Date</th>
                  <th className="py-3 px-4">Customer Details</th>
                  <th className="py-3 px-4">Shipping Destination</th>
                  <th className="py-3 px-4">Items / Total</th>
                  <th className="py-3 px-4">Payment</th>
                  <th className="py-3 px-4">Order Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-luxury-border font-light">
                {filteredOrders.map((ord) => (
                  <tr key={ord.id} className="hover:bg-stone-50 transition-colors">
                    <td className="py-3 px-4">
                      <span className="font-mono font-bold text-luxury-gold block">
                        #{ord.order_number}
                      </span>
                      <span className="text-[10px] text-stone-400">
                        {new Date(ord.created_at).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </span>
                    </td>

                    <td className="py-3 px-4">
                      <span className="text-luxury-dark font-medium block">{ord.customer_name}</span>
                      <span className="text-[10px] text-stone-500 font-mono block">
                        {ord.customer_phone}
                      </span>
                      <span className="text-[10px] text-stone-400 block">{ord.customer_email}</span>
                    </td>

                    <td className="py-3 px-4 text-stone-600">
                      <span className="block truncate max-w-xs">{ord.shipping_address}</span>
                      <span className="text-[10px] text-stone-400">
                        {ord.shipping_city}, {ord.shipping_state} ({ord.shipping_pincode})
                      </span>
                    </td>

                    <td className="py-3 px-4">
                      <span className="text-stone-600 block">
                        {ord.items?.length || 1} {(ord.items?.length || 1) === 1 ? 'item' : 'items'}
                      </span>
                      <span className="font-mono font-bold text-luxury-gold block">
                        {formatPrice(ord.total_amount)}
                      </span>
                    </td>

                    <td className="py-3 px-4">
                      <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded text-[10px] uppercase font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        <ShieldCheck className="w-3 h-3" />
                        <span>{ord.payment_status}</span>
                      </span>
                      <span className="block text-[10px] text-stone-400 font-mono mt-0.5">
                        {ord.payment_method === 'razorpay' ? 'Razorpay' : 'PhonePe'}
                      </span>
                    </td>

                    {/* Status updater */}
                    <td className="py-3 px-4">
                      <select
                        value={ord.order_status}
                        onChange={(e) => handleStatusChange(ord.id, e.target.value as OrderStatus)}
                        className={`text-[10px] uppercase font-semibold px-2 py-1 rounded border focus:outline-none ${getStatusBadge(
                          ord.order_status
                        )}`}
                      >
                        <option value="pending">Pending</option>
                        <option value="confirmed">Confirmed</option>
                        <option value="processing">Processing</option>
                        <option value="shipped">Shipped</option>
                        <option value="delivered">Delivered</option>
                        <option value="cancelled">Cancelled</option>
                      </select>
                    </td>

                    <td className="py-3 px-4 text-right">
                      <button
                        onClick={() => {
                          setSelectedOrder(ord);
                          setOrderNoteDraft(ord.notes || '');
                        }}
                        className="px-3 py-1 bg-luxury-gold/10 text-luxury-gold border border-luxury-gold/30 hover:bg-luxury-gold hover:text-white rounded text-[11px] uppercase tracking-wider font-semibold transition-colors"
                      >
                        Details
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ORDER DETAILS MODAL / DRAWER */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
          <div
            className="bg-white border border-luxury-border rounded-2xl max-w-2xl w-full p-6 sm:p-8 space-y-6 text-luxury-dark max-h-[90vh] overflow-y-auto shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-center border-b border-luxury-border pb-4">
              <div>
                <span className="text-[10px] uppercase tracking-widest text-luxury-gold font-mono font-medium">
                  Order Invoice
                </span>
                <h2 className="font-serif text-2xl text-luxury-dark">
                  #{selectedOrder.order_number}
                </h2>
              </div>
              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={() =>
                    navigate(
                      `/admin/coupons?returnOrder=${encodeURIComponent(selectedOrder.order_number)}&name=${encodeURIComponent(
                        selectedOrder.customer_name || ''
                      )}&phone=${encodeURIComponent(selectedOrder.customer_phone || '')}&amount=${encodeURIComponent(
                        String(selectedOrder.subtotal || selectedOrder.total_amount || 0)
                      )}`
                    )
                  }
                  className="px-3 py-1.5 bg-purple-700 hover:bg-purple-800 text-white rounded text-[11px] font-semibold flex items-center space-x-1 transition-colors"
                  title="Issue a Private Return Store Credit code for this order"
                >
                  <Lock className="w-3 h-3" />
                  <span>Issue Return Credit</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-3 py-1.5 bg-stone-100 hover:bg-stone-200 text-black rounded text-[11px] font-semibold flex items-center space-x-1 transition-colors"
                  title="Print Order Slip"
                >
                  <Printer className="w-3 h-3" />
                  <span className="hidden sm:inline">Print</span>
                </button>
                <button
                  onClick={() => setSelectedOrder(null)}
                  className="p-1 text-stone-400 hover:text-luxury-dark"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Order Status Controller */}
            <div className="p-4 bg-stone-50 rounded-xl border border-luxury-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <span className="text-[10px] uppercase tracking-wider text-stone-400 block font-medium">
                  Current Order Status
                </span>
                <span className="text-sm font-semibold text-luxury-dark uppercase tracking-wider">
                  {selectedOrder.order_status}
                </span>
              </div>

              <div className="flex items-center space-x-2">
                <span className="text-xs text-stone-500 font-light">Update:</span>
                <select
                  value={selectedOrder.order_status}
                  onChange={(e) => handleStatusChange(selectedOrder.id, e.target.value as OrderStatus)}
                  className="bg-white border border-luxury-gold text-luxury-gold text-xs rounded px-3 py-1.5 focus:outline-none font-medium"
                >
                  <option value="pending">Pending</option>
                  <option value="confirmed">Confirmed</option>
                  <option value="processing">Processing</option>
                  <option value="shipped">Shipped</option>
                  <option value="delivered">Delivered</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>
            </div>

            {/* Customer & Shipping Details */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="p-4 bg-stone-50 rounded-lg border border-luxury-border space-y-2">
                <span className="uppercase tracking-wider text-luxury-gold font-medium block">
                  Client Coordinates
                </span>
                <p className="text-luxury-dark font-medium text-sm">{selectedOrder.customer_name}</p>
                <p className="text-stone-600 font-mono">{selectedOrder.customer_phone}</p>
                <p className="text-stone-500 break-all">{selectedOrder.customer_email}</p>

                <div className="pt-2 border-t border-luxury-border space-y-1.5">
                  <span className="text-[10px] uppercase font-bold text-stone-500 block">
                    Instant WhatsApp Alerts (1-Click Send)
                  </span>
                  <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                    <a
                      href={whatsappService.getDirectWhatsAppUrl('ORDER_PLACED', {
                        customerName: selectedOrder.customer_name,
                        customerPhone: selectedOrder.customer_phone,
                        orderNumber: selectedOrder.order_number,
                        totalAmount: selectedOrder.total_amount,
                        items: selectedOrder.items,
                      })}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-1.5 bg-white border border-luxury-border hover:border-emerald-500 rounded text-stone-700 hover:text-emerald-700 flex items-center space-x-1"
                    >
                      <MessageCircle className="w-3 h-3 text-emerald-600 shrink-0" />
                      <span className="truncate">Confirmed Msg</span>
                    </a>

                    <a
                      href={whatsappService.getDirectWhatsAppUrl('ORDER_SHIPPED', {
                        customerName: selectedOrder.customer_name,
                        customerPhone: selectedOrder.customer_phone,
                        orderNumber: selectedOrder.order_number,
                        courierName: selectedOrder.courier_name,
                        awbCode: selectedOrder.awb_code,
                        trackingUrl: selectedOrder.tracking_url,
                      })}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-1.5 bg-white border border-luxury-border hover:border-purple-500 rounded text-stone-700 hover:text-purple-700 flex items-center space-x-1"
                    >
                      <Truck className="w-3 h-3 text-purple-600 shrink-0" />
                      <span className="truncate">Dispatched Msg</span>
                    </a>

                    <a
                      href={whatsappService.getDirectWhatsAppUrl('ORDER_DELIVERED', {
                        customerName: selectedOrder.customer_name,
                        customerPhone: selectedOrder.customer_phone,
                        orderNumber: selectedOrder.order_number,
                      })}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-1.5 bg-white border border-luxury-border hover:border-green-500 rounded text-stone-700 hover:text-green-700 flex items-center space-x-1"
                    >
                      <CheckCircle className="w-3 h-3 text-green-600 shrink-0" />
                      <span className="truncate">Delivered Msg</span>
                    </a>

                    <a
                      href={whatsappService.getDirectWhatsAppUrl('ORDER_CANCELLED', {
                        customerName: selectedOrder.customer_name,
                        customerPhone: selectedOrder.customer_phone,
                        orderNumber: selectedOrder.order_number,
                      })}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-1.5 bg-white border border-luxury-border hover:border-red-500 rounded text-stone-700 hover:text-red-700 flex items-center space-x-1"
                    >
                      <XCircle className="w-3 h-3 text-red-500 shrink-0" />
                      <span className="truncate">Cancelled Msg</span>
                    </a>
                  </div>

                  {(() => {
                    const cleanDigits = (selectedOrder.customer_phone || '').replace(/\D/g, '');
                    const phoneWithCode =
                      cleanDigits.length === 10 ? `91${cleanDigits}` : cleanDigits;
                    const firstItem = selectedOrder.items?.[0];
                    const reviewPortalUrl = firstItem?.product_name
                      ? `${window.location.origin}/shop?search=${encodeURIComponent(firstItem.product_name)}`
                      : `${window.location.origin}/collections`;
                    const msgText = `Hi ${selectedOrder.customer_name}, thank you for ordering ${
                      firstItem?.product_name || 'your Aleez fragrance'
                    } (Order #${
                      selectedOrder.order_number
                    })! We would truly value your review on how it wears and performs: ${reviewPortalUrl} — enter Order #${
                      selectedOrder.order_number
                    } on the product page to get your Verified Buyer badge.`;
                    const waUrl = `https://wa.me/${phoneWithCode}?text=${encodeURIComponent(msgText)}`;

                    return (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-1.5 w-full p-2 bg-white border border-luxury-border hover:border-black rounded text-black flex items-center justify-center space-x-1.5 text-[10px] font-semibold uppercase tracking-wider transition-colors"
                      >
                        <Star className="w-3 h-3 fill-black text-black shrink-0" />
                        <span>Request Review on WhatsApp</span>
                      </a>
                    );
                  })()}
                </div>
              </div>

              <div className="p-4 bg-stone-50 rounded-lg border border-luxury-border space-y-1.5">
                <span className="uppercase tracking-wider text-luxury-gold font-medium block">
                  Delivery Destination
                </span>
                <p className="text-luxury-dark">{selectedOrder.shipping_address}</p>
                <p className="text-stone-600">
                  {selectedOrder.shipping_city}, {selectedOrder.shipping_state}
                </p>
                <p className="font-mono text-stone-500">PIN: {selectedOrder.shipping_pincode}</p>
                <div className="pt-2 border-t border-stone-200 space-y-1.5">
                  <label className="text-[10px] uppercase font-semibold text-stone-500 block">
                    Order / Delivery Notes (Internal)
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={orderNoteDraft}
                      onChange={(e) => setOrderNoteDraft(e.target.value)}
                      placeholder="Add tracking note, return status, or client request..."
                      className="flex-1 bg-white border border-stone-300 rounded px-2 py-1 text-[11px] text-black focus:outline-none focus:border-black"
                    />
                    <button
                      type="button"
                      disabled={savingNote}
                      onClick={async () => {
                        setSavingNote(true);
                        try {
                          const updated = { ...selectedOrder, notes: orderNoteDraft };
                          await dbService.saveOrder(updated);
                          setOrders((prev) => prev.map((o) => (o.id === selectedOrder.id ? updated : o)));
                          setSelectedOrder(updated);
                        } finally {
                          setSavingNote(false);
                        }
                      }}
                      className="px-2.5 py-1 bg-black text-white rounded text-[10px] uppercase font-semibold hover:bg-neutral-800 disabled:opacity-50"
                    >
                      {savingNote ? '...' : 'Save'}
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Purchased Items List */}
            <div className="space-y-3">
              <span className="uppercase tracking-wider text-stone-500 text-xs font-medium block">
                Purchased Fragrances
              </span>
              <div className="space-y-2 border border-luxury-border rounded-lg overflow-hidden">
                {selectedOrder.items?.map((item, idx) => (
                  <div
                    key={idx}
                    className="p-3 bg-stone-50 flex items-center justify-between border-b border-luxury-border last:border-none text-xs"
                  >
                    <div className="flex items-center space-x-3">
                      {item.product_image && (
                        <img
                          src={item.product_image}
                          alt=""
                          className="w-12 h-12 object-cover rounded bg-stone-100"
                        />
                      )}
                      <div>
                        <span className="font-medium text-luxury-dark block">{item.product_name}</span>
                        <span className="text-stone-500 font-mono text-[11px]">
                          {formatPrice(item.unit_price)} × {item.quantity}
                        </span>
                      </div>
                    </div>
                    <span className="font-mono text-luxury-gold font-bold">
                      {formatPrice(item.total_price)}
                    </span>
                  </div>
                ))}
              </div>

              {/* Price Breakdown */}
              <div className="p-4 bg-stone-50 rounded-lg border border-luxury-border space-y-1.5 text-xs">
                <div className="flex justify-between text-stone-500">
                  <span>Subtotal</span>
                  <span className="font-mono text-luxury-dark">{formatPrice(selectedOrder.subtotal)}</span>
                </div>
                <div className="flex justify-between text-stone-500">
                  <span>Shipping Fee</span>
                  <span className="font-mono text-luxury-dark">
                    {selectedOrder.shipping_charge === 0 ? 'Free' : formatPrice(selectedOrder.shipping_charge)}
                  </span>
                </div>
                {Boolean(selectedOrder.discount_amount && selectedOrder.discount_amount > 0) && (
                  <div className="flex justify-between text-emerald-600 font-medium">
                    <span>
                      Coupon Discount {selectedOrder.coupon_code ? `(${selectedOrder.coupon_code})` : ''}
                    </span>
                    <span className="font-mono">-{formatPrice(selectedOrder.discount_amount || 0)}</span>
                  </div>
                )}
                <div className="flex justify-between text-sm font-semibold text-luxury-dark pt-2 border-t border-luxury-border">
                  <span>Total Amount Paid</span>
                  <span className="font-mono text-luxury-gold font-bold text-base">
                    {formatPrice(selectedOrder.total_amount)}
                  </span>
                </div>
              </div>
            </div>

            {/* Payment Gateway Verification Data */}
            <div className="p-3 rounded bg-stone-100 border border-luxury-border text-[11px] text-stone-600 space-y-1 font-mono">
              <span className="text-luxury-gold block uppercase font-sans font-medium">
                Payment Verification Coordinates
              </span>
              <p>Gateway Ref: {selectedOrder.phonepe_order_id || selectedOrder.razorpay_order_id || selectedOrder.order_number}</p>
              <p>Transaction ID: {selectedOrder.phonepe_transaction_id || selectedOrder.razorpay_payment_id || 'Verified'}</p>
              <p>Payment Method: Online Prepaid ({selectedOrder.payment_method === 'razorpay' ? 'Razorpay (Legacy)' : 'PhonePe for Business'})</p>
            </div>

            {/* Shiprocket Delivery & Logistics Panel */}
            <div className="p-4 rounded-lg bg-stone-50 border border-luxury-border space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <Truck className="w-4 h-4 text-luxury-gold" />
                  <span className="text-xs uppercase tracking-wider font-semibold text-luxury-dark">
                    Shiprocket Delivery & Dispatch
                  </span>
                </div>
                {selectedOrder.awb_code ? (
                  <span className="px-2 py-0.5 rounded text-[10px] uppercase font-bold bg-purple-50 text-purple-700 border border-purple-200">
                    Dispatched
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded text-[10px] uppercase font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                    Awaiting Courier
                  </span>
                )}
              </div>

              {selectedOrder.awb_code ? (
                <div className="space-y-2 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] font-mono">
                    <div className="p-2 bg-white rounded border border-luxury-border">
                      <span className="text-stone-400 block text-[9px] uppercase font-sans">Assigned Courier</span>
                      <span className="font-bold text-luxury-dark">{selectedOrder.courier_name || 'Delhivery Surface'}</span>
                    </div>
                    <div className="p-2 bg-white rounded border border-luxury-border">
                      <span className="text-stone-400 block text-[9px] uppercase font-sans">AWB Tracking Code</span>
                      <span className="font-bold text-luxury-gold">{selectedOrder.awb_code}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {selectedOrder.tracking_url && (
                      <a
                        href={selectedOrder.tracking_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-1.5 bg-black text-white hover:bg-neutral-800 rounded text-[11px] uppercase tracking-wider font-semibold inline-flex items-center space-x-1.5 transition-colors"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Track on Shiprocket</span>
                      </a>
                    )}

                    <a
                      href={`https://wa.me/${selectedOrder.customer_phone.replace(/[^0-9]/g, '')}?text=${encodeURIComponent(
                        `Hi ${selectedOrder.customer_name}, your order #${selectedOrder.order_number} from Aleez Perfumes has been dispatched via ${selectedOrder.courier_name || 'Delhivery Surface'}!\n\nAWB Tracking: ${selectedOrder.awb_code}\nTrack here: ${selectedOrder.tracking_url || `https://shiprocket.co/tracking/${selectedOrder.awb_code}`}`
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-[11px] uppercase tracking-wider font-semibold inline-flex items-center space-x-1.5 transition-colors"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>WhatsApp Tracking to Client</span>
                    </a>
                  </div>
                </div>
              ) : (
                <div className="space-y-2 pt-1">
                  <p className="text-xs text-stone-600 font-light">
                    Assign courier and generate AWB tracking code for this order using Delhivery or Blue Dart Surface (compliant with fragrance liquid transport).
                  </p>
                  <button
                    onClick={() => handleDispatchShiprocket(selectedOrder)}
                    disabled={dispatchingId === selectedOrder.id}
                    className="w-full py-2.5 bg-luxury-gold hover:bg-luxury-goldHover text-white rounded text-xs uppercase tracking-wider font-bold transition-all shadow-sm flex items-center justify-center space-x-2"
                  >
                    <Truck className={`w-4 h-4 ${dispatchingId === selectedOrder.id ? 'animate-bounce' : ''}`} />
                    <span>
                      {dispatchingId === selectedOrder.id
                        ? 'Allocating Courier & AWB...'
                        : 'Dispatch via Shiprocket (Delhivery Surface)'}
                    </span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
