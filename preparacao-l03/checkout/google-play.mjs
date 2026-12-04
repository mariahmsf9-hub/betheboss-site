// Call with responses from Android Publisher over server OAuth, never client JSON.
export function inspectPrepaidPurchase({ subscription, order, product, basePlan,
  accountBinding, testEnvironment, now = Date.now() }) {
  const lines = subscription?.lineItems;
  if (!Array.isArray(lines) || lines.length !== 1 || !accountBinding ||
      subscription.externalAccountIdentifiers?.obfuscatedExternalAccountId !== accountBinding ||
      !!subscription.testPurchase !== testEnvironment) return null;
  const [line] = lines;
  const orderId = line.latestSuccessfulOrderId;
  if (line.productId !== product || line.offerDetails?.basePlanId !== basePlan ||
      !line.prepaidPlan || line.autoRenewingPlan || !orderId || order?.orderId !== orderId) return null;
  const expiresAt = Date.parse(line.expiryTime);
  const startsAt = Date.parse(subscription.startTime);
  if (!Number.isFinite(expiresAt) || !Number.isFinite(startsAt) || expiresAt <= startsAt) return null;
  const {units, nanos, currencyCode} = order.total ?? {};
  const amount = Number(units ?? '0') * 100 + (nanos ?? 0) / 10_000_000;
  if (!Number.isSafeInteger(amount) || amount < 0 || currencyCode !== 'BRL') return null;
  const state = subscription.subscriptionState;
  if (state === 'SUBSCRIPTION_STATE_PENDING') return {state:'pending'};
  if (state === 'SUBSCRIPTION_STATE_EXPIRED' || expiresAt <= now) return {state:'expired'};
  if (!['SUBSCRIPTION_STATE_ACTIVE','SUBSCRIPTION_STATE_CANCELED'].includes(state)) return null;
  return {
    state: 'verified', orderId, currency: currencyCode, amount,
    startsAt, expiresAt,
    acknowledge: subscription.acknowledgementState === 'ACKNOWLEDGEMENT_STATE_PENDING',
  };
}
