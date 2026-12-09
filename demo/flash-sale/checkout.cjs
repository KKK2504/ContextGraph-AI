function createCheckout({holdMinutes=5, maximumAttempts=3}={}) {
  const orders=new Map();
  const holds=new Map();
  const committed=new Set();
  const outbox=new Set();
  const shipments=new Set();
  const references=new Map();
  const refunds=new Set();
  const audit=[];
  function record(order, state, minute) {
    order.state=state;
    audit.push({order:order.id, reference:order.reference, state, minute});
  }
  function capture(reference, minute) {
    const order=orders.get(references.get(reference));
    if (!order) throw Error("Unknown payment reference");
    if (order.state==="paid" || order.state==="refund_requested") return;
    const hold=holds.get(order.sku);
    if (!hold || hold.owner!==order.id || minute>=hold.until || committed.has(order.sku)) {
      refunds.add(reference);
      record(order,"refund_requested",minute);
      return;
    }
    committed.add(order.sku);
    outbox.add(order.id);
    record(order,"paid",minute);
  }
  function submit(id, sku, minute, authorize) {
    if (orders.has(id)) {
      if (orders.get(id).sku!==sku) throw Error("Order key reused for another SKU");
      return orders.get(id).state;
    }
    const hold=holds.get(sku);
    if (committed.has(sku) || (hold && minute<hold.until)) return "sold_out";
    const order={id,sku,reference:"pay-"+id,attempts:0};
    orders.set(id,order);
    references.set(order.reference,id);
    holds.set(sku,{owner:id,until:minute+holdMinutes});
    record(order,"pending",minute);
    while (order.attempts<maximumAttempts) {
      order.attempts++;
      const outcome=authorize(order.reference);
      if (outcome==="captured") capture(order.reference,minute);
      else if (outcome==="declined") {
        holds.delete(sku);
        record(order,"declined",minute);
      } else if (outcome==="preauth_timeout") continue;
      else if (outcome!=="unknown") throw Error("Invalid provider outcome");
      return order.state;
    }
    holds.delete(sku);
    record(order,"PAY_RETRY_LIMIT",minute);
    return order.state;
  }
  function dispatch(id, crashBeforeAck=false) {
    if (!outbox.has(id)) return;
    // The simulated warehouse accepts the order ID as its idempotency key.
    shipments.add(id);
    if (!crashBeforeAck) outbox.delete(id);
  }
  return {submit,capture,dispatch,orders,shipments,outbox,refunds,audit};
}
module.exports = { createCheckout };
