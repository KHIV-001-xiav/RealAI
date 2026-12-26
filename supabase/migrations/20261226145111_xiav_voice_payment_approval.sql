-- Allow the voice agent to queue secure payment-link creation for explicit human approval.
-- The actual payment link is created only after the approval action is approved.
alter table public.approval_requests
  drop constraint if exists approval_requests_action_type_check;

alter table public.approval_requests
  add constraint approval_requests_action_type_check
  check (action_type in (
    'create_customer',
    'update_customer',
    'create_product',
    'update_product',
    'receive_stock',
    'create_order',
    'confirm_order',
    'cancel_order',
    'fulfill_order',
    'record_payment',
    'create_payment_link',
    'publish_listing',
    'send_purchase_order'
  ));
