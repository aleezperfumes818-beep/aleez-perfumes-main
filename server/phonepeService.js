import crypto from 'crypto';

const SANDBOX_BASE_URL = 'https://api-preprod.phonepe.com/apis/pg-sandbox';
const PROD_AUTH_URL = 'https://api.phonepe.com/apis/identity-manager/v1/oauth/token';
const PROD_PG_BASE_URL = 'https://api.phonepe.com/apis/pg';
const PROD_V1_BASE_URL = 'https://api.phonepe.com/apis/hermes';

let cachedToken = {
  accessToken: '',
  expiresAtMs: 0,
  envKey: '',
};

export const getPhonePeConfig = () => {
  const clientId = (process.env.PHONEPE_CLIENT_ID || '').trim();
  const clientSecret = (process.env.PHONEPE_CLIENT_SECRET || '').trim();
  const clientVersion = (process.env.PHONEPE_CLIENT_VERSION || '1').trim();

  const merchantId = (process.env.PHONEPE_MERCHANT_ID || '').trim();
  const saltKey = (process.env.PHONEPE_SALT_KEY || '').trim();
  const saltIndex = (process.env.PHONEPE_SALT_INDEX || '1').trim();

  const envRaw = (process.env.PHONEPE_ENV || 'PRODUCTION').trim().toUpperCase();
  const env = envRaw === 'SANDBOX' || envRaw === 'UAT' || envRaw === 'PREPROD' ? 'SANDBOX' : 'PRODUCTION';

  const hasV2 =
    Boolean(clientId && clientSecret) &&
    !clientId.includes('your_') &&
    !clientId.includes('placeholder') &&
    !clientSecret.includes('your_');

  const hasV1 =
    Boolean(merchantId && saltKey) &&
    !merchantId.includes('your_') &&
    !saltKey.includes('your_');

  const mode = hasV2 ? 'v2' : hasV1 ? 'v1' : 'mock';

  return {
    mode,
    isMock: mode === 'mock',
    env,
    clientId,
    clientSecret,
    clientVersion,
    merchantId,
    saltKey,
    saltIndex,
    webhookUsername: (process.env.PHONEPE_WEBHOOK_USERNAME || '').trim(),
    webhookPassword: (process.env.PHONEPE_WEBHOOK_PASSWORD || '').trim(),
  };
};

const getV2AccessToken = async (cfg) => {
  const now = Date.now();
  const cacheSig = `${cfg.env}:${cfg.clientId}`;
  if (cachedToken.accessToken && cachedToken.envKey === cacheSig && now < cachedToken.expiresAtMs - 60000) {
    return cachedToken.accessToken;
  }

  const tokenUrl =
    cfg.env === 'SANDBOX'
      ? `${SANDBOX_BASE_URL}/v1/oauth/token`
      : PROD_AUTH_URL;

  const form = new URLSearchParams({
    client_id: cfg.clientId,
    client_version: cfg.clientVersion || '1',
    client_secret: cfg.clientSecret,
    grant_type: 'client_credentials',
  });

  const res = await fetch(tokenUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: form.toString(),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.access_token) {
    throw new Error(data?.message || data?.error || `PhonePe OAuth failed (HTTP ${res.status})`);
  }

  const expiresInSec = Number(data.expires_in) || 900;
  const expiresAtMs = data.expires_at ? Number(data.expires_at) * 1000 : now + expiresInSec * 1000;

  cachedToken = {
    accessToken: data.access_token,
    expiresAtMs,
    envKey: cacheSig,
  };

  return data.access_token;
};

export const testPhonePeConnection = async () => {
  const cfg = getPhonePeConfig();
  if (cfg.isMock) {
    return {
      success: true,
      isMock: true,
      mode: 'mock',
      env: cfg.env,
      message: 'PhonePe is in Test Simulation mode. Add PHONEPE_CLIENT_ID & PHONEPE_CLIENT_SECRET for live payments.',
    };
  }

  if (cfg.mode === 'v2') {
    await getV2AccessToken(cfg);
    return {
      success: true,
      isMock: false,
      mode: 'v2',
      env: cfg.env,
      message: `Connected to PhonePe Business Standard Checkout v2 (${cfg.env}).`,
    };
  }

  return {
    success: true,
    isMock: false,
    mode: 'v1',
    env: cfg.env,
    message: `PhonePe v1 Merchant Salt configuration loaded (${cfg.env}).`,
  };
};

export const initiatePhonePePayment = async ({
  merchantOrderId,
  amountPaisa,
  redirectUrl,
  customerName,
  customerEmail,
  customerPhone,
  userId,
}) => {
  const cfg = getPhonePeConfig();

  if (cfg.isMock) {
    if (process.env.NODE_ENV === 'production' && process.env.ALLOW_MOCK_PAYMENTS !== 'true') {
      throw new Error('PhonePe payment gateway credentials are not configured in production.');
    }
    const separator = redirectUrl.includes('?') ? '&' : '?';
    return {
      success: true,
      isMock: true,
      mode: 'mock',
      phonepeOrderId: `OMO_MOCK_${Date.now()}`,
      redirectUrl: `${redirectUrl}${separator}mock=true`,
    };
  }

  // Standard Checkout V2 (OAuth)
  if (cfg.mode === 'v2') {
    const token = await getV2AccessToken(cfg);
    const payUrl =
      cfg.env === 'SANDBOX'
        ? `${SANDBOX_BASE_URL}/checkout/v2/pay`
        : `${PROD_PG_BASE_URL}/checkout/v2/pay`;

    const payload = {
      merchantOrderId,
      amount: amountPaisa,
      expireAfter: 1200,
      metaInfo: {
        udf1: (customerName || '').slice(0, 120),
        udf2: (customerEmail || '').slice(0, 120),
        udf3: (customerPhone || '').slice(0, 40),
      },
      paymentFlow: {
        type: 'PG_CHECKOUT',
        message: `Aleez Perfumes Order #${merchantOrderId}`,
        merchantUrls: {
          redirectUrl,
        },
      },
    };

    const res = await fetch(payUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `O-Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.redirectUrl) {
      throw new Error(data?.message || data?.code || `PhonePe Pay initiation failed (HTTP ${res.status})`);
    }

    return {
      success: true,
      isMock: false,
      mode: 'v2',
      phonepeOrderId: data.orderId || '',
      state: data.state || 'PENDING',
      redirectUrl: data.redirectUrl,
    };
  }

  // Legacy V1 PG API Fallback (Merchant ID + Salt Key)
  const v1Base = cfg.env === 'SANDBOX' ? SANDBOX_BASE_URL : PROD_V1_BASE_URL;
  const v1Payload = {
    merchantId: cfg.merchantId,
    merchantTransactionId: merchantOrderId,
    merchantUserId: userId || `MUID_${Date.now()}`,
    amount: amountPaisa,
    redirectUrl,
    redirectMode: 'REDIRECT',
    mobileNumber: (customerPhone || '').replace(/\D/g, '').slice(-10) || undefined,
    paymentInstrument: { type: 'PAY_PAGE' },
  };
  const base64Payload = Buffer.from(JSON.stringify(v1Payload)).toString('base64');
  const checksum =
    crypto.createHash('sha256').update(`${base64Payload}/pg/v1/pay${cfg.saltKey}`).digest('hex') +
    `###${cfg.saltIndex}`;

  const res = await fetch(`${v1Base}/pg/v1/pay`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-VERIFY': checksum,
    },
    body: JSON.stringify({ request: base64Payload }),
  });

  const data = await res.json().catch(() => ({}));
  const v1Redirect = data?.data?.instrumentResponse?.redirectInfo?.url;
  if (!res.ok || !data?.success || !v1Redirect) {
    throw new Error(data?.message || `PhonePe v1 initiation failed (HTTP ${res.status})`);
  }

  return {
    success: true,
    isMock: false,
    mode: 'v1',
    phonepeOrderId: merchantOrderId,
    redirectUrl: v1Redirect,
  };
};

export const verifyPhonePeOrderStatus = async (merchantOrderId) => {
  const cfg = getPhonePeConfig();

  if (cfg.isMock) {
    if (process.env.NODE_ENV === 'production' && process.env.ALLOW_MOCK_PAYMENTS !== 'true') {
      throw new Error('PhonePe payment gateway credentials are not configured in production.');
    }
    return {
      success: true,
      isMock: true,
      state: 'COMPLETED',
      orderId: `OMO_MOCK_${Date.now()}`,
      transactionId: `PP_TXN_${Date.now()}`,
      paymentMode: 'UPI_SIMULATED',
    };
  }

  if (cfg.mode === 'v2') {
    const token = await getV2AccessToken(cfg);
    const statusUrl =
      cfg.env === 'SANDBOX'
        ? `${SANDBOX_BASE_URL}/checkout/v2/order/${encodeURIComponent(merchantOrderId)}/status?details=false`
        : `${PROD_PG_BASE_URL}/checkout/v2/order/${encodeURIComponent(merchantOrderId)}/status?details=false`;

    const res = await fetch(statusUrl, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `O-Bearer ${token}`,
      },
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.state) {
      throw new Error(data?.message || `PhonePe status check failed (HTTP ${res.status})`);
    }

    const latestAttempt = Array.isArray(data.paymentDetails) ? data.paymentDetails[0] : null;
    return {
      success: true,
      isMock: false,
      state: data.state, // COMPLETED | PENDING | FAILED
      orderId: data.orderId || merchantOrderId,
      transactionId: latestAttempt?.transactionId || data.orderId || merchantOrderId,
      paymentMode: latestAttempt?.paymentMode || 'PHONEPE',
      amount: data.amount,
      raw: data,
    };
  }

  // Legacy V1 status check
  const v1Base = cfg.env === 'SANDBOX' ? SANDBOX_BASE_URL : PROD_V1_BASE_URL;
  const endpoint = `/pg/v1/status/${cfg.merchantId}/${merchantOrderId}`;
  const xVerify =
    crypto.createHash('sha256').update(`${endpoint}${cfg.saltKey}`).digest('hex') +
    `###${cfg.saltIndex}`;

  const res = await fetch(`${v1Base}${endpoint}`, {
    method: 'GET',
    headers: {
      'Content-Type': 'application/json',
      'X-VERIFY': xVerify,
      'X-MERCHANT-ID': cfg.merchantId,
    },
  });

  const data = await res.json().catch(() => ({}));
  const code = data?.code;
  const state =
    code === 'PAYMENT_SUCCESS'
      ? 'COMPLETED'
      : code === 'PAYMENT_PENDING'
      ? 'PENDING'
      : 'FAILED';

  return {
    success: true,
    isMock: false,
    state,
    orderId: data?.data?.merchantTransactionId || merchantOrderId,
    transactionId: data?.data?.transactionId || merchantOrderId,
    paymentMode: data?.data?.paymentInstrument?.type || 'PHONEPE',
    amount: data?.data?.amount,
    raw: data,
  };
};

export const verifyPhonePeWebhookAuth = ({ authorizationHeader, xVerifyHeader, responseBase64 }) => {
  const cfg = getPhonePeConfig();

  if (cfg.webhookUsername && cfg.webhookPassword && authorizationHeader) {
    const expectedHash = crypto
      .createHash('sha256')
      .update(`${cfg.webhookUsername}:${cfg.webhookPassword}`)
      .digest('hex');
    const received = String(authorizationHeader).replace(/^SHA256\s+/i, '').trim();
    const expectedBuf = Buffer.from(expectedHash, 'utf8');
    const receivedBuf = Buffer.from(received, 'utf8');
    return expectedBuf.length === receivedBuf.length && crypto.timingSafeEqual(expectedBuf, receivedBuf);
  }

  if (cfg.saltKey && xVerifyHeader && responseBase64) {
    const expectedChecksum =
      crypto.createHash('sha256').update(`${responseBase64}${cfg.saltKey}`).digest('hex') +
      `###${cfg.saltIndex}`;
    const expectedBuf = Buffer.from(expectedChecksum, 'utf8');
    const receivedBuf = Buffer.from(String(xVerifyHeader), 'utf8');
    return expectedBuf.length === receivedBuf.length && crypto.timingSafeEqual(expectedBuf, receivedBuf);
  }

  return false;
};
