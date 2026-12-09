const test = require('node:test');
const { strictEqual } = require('node:assert');
const { createCheckout } = require('./checkout.cjs');

function cases(test,createCheckout,eq) {
  test("lost response, reservation expiry, competing buyer, callback redelivery and worker restart",()=>{
    const c=createCheckout();
    let calls=0;
    const uncertain=()=>{calls++;return "unknown"};
    eq(c.submit("A","last-unit",0,uncertain),"pending");
    eq(c.submit("A","last-unit",2,uncertain),"pending");
    eq(calls,1);
    eq(c.submit("B","last-unit",4,()=>"captured"),"sold_out");
    eq(c.submit("B","last-unit",5,()=>"captured"),"paid");
    c.capture("pay-A",6); c.capture("pay-A",7);
    c.dispatch("A"); c.dispatch("B",true);
    eq(c.outbox.has("B"),true);
    c.dispatch("B");
    eq([...c.shipments].join(","),"B");
    eq([...c.refunds].join(","),"pay-A");
    eq(c.outbox.size,0);
    eq(c.orders.get("A").state,"refund_requested");
  });
  for(const [arrival,expected] of [[4,"paid"],[5,"refund_requested"],[6,"refund_requested"]]) {
    test("callback at minute "+arrival+" reaches "+expected,()=>{
      const c=createCheckout();c.submit("A","unit",0,()=>"unknown");
      c.capture("pay-A",arrival);c.capture("pay-A",arrival);
      eq(c.orders.get("A").state,expected);
      eq(c.audit.length,2);
    });
  }
  test("safe transient retry reuses the same reference",()=>{
    const c=createCheckout();const refs=[];
    eq(c.submit("A","unit",0,ref=>{refs.push(ref);return refs.length===1?"preauth_timeout":"captured"}),"paid");
    eq(refs.join(","),"pay-A,pay-A");
  });
  test("three pre-authorization timeouts release stock",()=>{
    const c=createCheckout();eq(c.submit("A","unit",0,()=>"preauth_timeout"),"PAY_RETRY_LIMIT");
    eq(c.orders.get("A").attempts,3);eq(c.submit("B","unit",1,()=>"captured"),"paid");
  });
  test("decline ends immediately and frees the unit",()=>{
    const c=createCheckout();eq(c.submit("A","unit",0,()=>"declined"),"declined");
    eq(c.orders.get("A").attempts,1);eq(c.submit("B","unit",0,()=>"captured"),"paid");
  });
  test("unknown provider reference cannot dispatch or refund",()=>{
    const c=createCheckout();let rejected=false;try{c.capture("unmatched",0)}catch{rejected=true}
    eq(rejected,true);eq(c.outbox.size+c.refunds.size,0);
  });
  test("order refresh cannot substitute a new SKU",()=>{
    const c=createCheckout();c.submit("A","unit",0,()=>"unknown");
    let rejected=false;try{c.submit("A","other",1,()=>"captured")}catch{rejected=true}
    eq(rejected,true);eq(c.orders.size,1);
  });
}

cases(test, createCheckout, strictEqual);
